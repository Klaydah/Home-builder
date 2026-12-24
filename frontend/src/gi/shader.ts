import * as THREE from 'three';

/**
 * Учи всички стандартни материали (и тези от .glb) да взимат отразената светлина от 3D мрежата на gi/core.ts,
 * вместо от една обща снимка на небето. Отраженията (specular) остават от снимката на стаята.
 */
const empty = new THREE.Data3DTexture(new Uint16Array(4 * 6), 1, 1, 6);
empty.type = THREE.HalfFloatType;
empty.needsUpdate = true;

export const gi = {
  giTex: { value: empty as THREE.Data3DTexture },
  giN: { value: new THREE.Vector3(1, 1, 1) },
  giOrigin: { value: new THREE.Vector3() },
  giStep: { value: 1 },
  giOn: { value: 0 },
  giSky: { value: Array.from({ length: 6 }, () => new THREE.Vector3(1, 1, 1)) },
  /** стаята, от която е снимката за отраженията: стени, място на снимката (w = 1 включено) и средна светлина */
  giBoxA: { value: new THREE.Vector3() },
  giBoxB: { value: new THREE.Vector3() },
  giEye: { value: new THREE.Vector4() },
  giMean: { value: 0 },
};

const FN = /* glsl */ `
#ifdef STANDARD
  uniform highp sampler3D giTex;
  uniform vec3 giN; uniform vec3 giOrigin; uniform float giStep; uniform float giOn; uniform vec3 giSky[6];
  vec3 giFace(vec3 g, float f) {
    vec3 c = clamp(g, vec3(0.0), giN - 1.0) + 0.5;
    return texture(giTex, vec3(c.xy / giN.xy, (c.z + f * giN.z) / (6.0 * giN.z))).rgb;
  }
  vec3 giIrradiance(vec3 viewNormal) {
    mat3 inv = transpose(mat3(viewMatrix));
    vec3 n = normalize(inv * viewNormal), w = n * n;
    vec3 p = (isOrthographic ? inv * (-vViewPosition - viewMatrix[3].xyz) : cameraPosition - inv * vViewPosition) + n * min(0.1, giStep * 0.6);
    vec3 f = vec3(n.x > 0.0 ? 0.0 : 1.0, n.y > 0.0 ? 2.0 : 3.0, n.z > 0.0 ? 4.0 : 5.0);
    vec3 outside = giSky[int(f.x)] * w.x + giSky[int(f.y)] * w.y + giSky[int(f.z)] * w.z;
    vec3 g = (p - giOrigin) / giStep, e = max(-g, g - (giN - 1.0));
    float k = giOn * (1.0 - clamp(max(e.x, max(e.y, e.z)) / 2.0, 0.0, 1.0));
    if (k <= 0.0) return outside;
    return mix(outside, giFace(g, f.x) * w.x + giFace(g, f.y) * w.y + giFace(g, f.z) * w.z, k);
  }
#endif
`;

/** Снимката е направена от средата на стаята; лъчът се среща със стената и чак тогава се чете. Така прозорецът се отразява на мястото си в пода. */
const BOX = /* glsl */ `
  uniform vec3 giBoxA; uniform vec3 giBoxB; uniform vec4 giEye; uniform float giMean;
  vec3 giBoxed(vec3 r) {
    if (giEye.w < 0.5 || isOrthographic) return r;
    vec3 p = cameraPosition - transpose(mat3(viewMatrix)) * vViewPosition;
    if (any(lessThan(p, giBoxA - 0.06)) || any(greaterThan(p, giBoxB + 0.06))) return r;
    vec3 q = clamp(p, giBoxA + 0.002, giBoxB - 0.002), s = mix(vec3(1e-5), r, step(1e-5, abs(r))), m = max((giBoxA - q) / s, (giBoxB - q) / s);
    return normalize(q + r * min(m.x, min(m.y, m.z)) - giEye.xyz);
  }
`;

let done = false;
export function installGi() {
  if (done) return;
  done = true;
  const c = THREE.ShaderChunk as Record<string, string>;
  const call = 'iblIrradiance += getIBLIrradiance( geometryNormal );';
  if (!c.lights_fragment_maps.includes(call)) console.warn('GI: непозната версия на Three.js, светлината остава обикновена');
  c.lights_fragment_maps = c.lights_fragment_maps.replace(call, `iblIrradiance += giIrradiance( geometryNormal );
		#ifdef GI_THIN
			vec3 back = giIrradiance( - geometryNormal );
			iblIrradiance = iblIrradiance * 0.55 + mix( vec3( dot( back, vec3( 0.3, 0.6, 0.1 ) ) ), back, 0.12 ) * 0.95; // светлината минава през плата
		#endif`);
  // отраженията: стъпват по стените на стаята и гаснат там, където е тъмно (под дивана, в ъгъла)
  const seek = 'reflectVec = inverseTransformDirection( reflectVec, viewMatrix );', env = c.envmap_physical_pars_fragment;
  c.envmap_physical_pars_fragment = env.replace('vec3 getIBLRadiance(', `${BOX}
	vec3 getIBLRadiance(`).replace(seek, `${seek}
			reflectVec = giBoxed( reflectVec );`);
  c.lights_fragment_maps = c.lights_fragment_maps.replace('radiance += getIBLRadiance( geometryViewDir, geometryNormal, material.roughness );', `
		float giDim = 1.0;
		#ifdef STANDARD
			if ( giEye.w > 0.5 && giMean > 0.0 ) giDim = clamp( dot( giIrradiance( geometryNormal ), vec3( 0.3, 0.6, 0.1 ) ) / giMean, 0.1, 1.0 );
		#endif
		radiance += getIBLRadiance( geometryViewDir, geometryNormal, material.roughness ) * giDim;`)
    .replace('clearcoatRadiance += getIBLRadiance( geometryViewDir, geometryClearcoatNormal, material.clearcoatRoughness );', 'clearcoatRadiance += getIBLRadiance( geometryViewDir, geometryClearcoatNormal, material.clearcoatRoughness ) * giDim;');
  // прозирното перде свети цялото, и гънката откъм слънцето, и тази от другата страна: нишките разсейват светлината
  const lit = 'reflectedLight.directDiffuse += irradiance * BRDF_Lambert( material.diffuseColor );';
  c.lights_physical_pars_fragment = c.lights_physical_pars_fragment.replace(lit, `#ifdef GI_SHEER
		irradiance = directLight.color * ( 0.3 + 0.22 * abs( dot( geometryNormal, directLight.direction ) ) );
	#endif
	${lit}`) + FN;
  // една счупена точка (слънце право в огледало) иначе заразява снимката за отраженията и почернява цялата стая
  c.opaque_fragment = 'outgoingLight = any( isnan( outgoingLight ) ) ? vec3( 0.0 ) : min( outgoingLight, vec3( 250.0 ) );\n' + c.opaque_fragment;
  // AgX по подразбиране е блед; този завършек дава контраста на истинска снимка
  const agx = 'color = agxDefaultContrastApprox( color );';
  if (c.tonemapping_pars_fragment.includes(agx))
    c.tonemapping_pars_fragment = c.tonemapping_pars_fragment.replace(agx, agx + ' color = pow( max( color, 0.0 ), vec3( 1.22 ) ); color = mix( vec3( dot( color, vec3( 0.2126, 0.7152, 0.0722 ) ) ), color, 1.22 );');
  THREE.Material.prototype.onBeforeCompile = function (this: THREE.Material, shader) {
    if (!(this as THREE.MeshStandardMaterial).isMeshStandardMaterial) return;
    Object.assign(shader.uniforms, gi);
  };
}

export function applyGi(r: import('./core').GiResult) {
  const [x, y, z] = r.n;
  const t = new THREE.Data3DTexture(r.data, x, y, z * 6);
  t.type = THREE.HalfFloatType;
  t.format = THREE.RGBAFormat;
  t.minFilter = t.magFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  if (gi.giOn.value) gi.giTex.value.dispose();
  gi.giTex.value = t;
  gi.giN.value.set(x, y, z);
  gi.giOrigin.value.set(...r.origin);
  gi.giStep.value = r.step;
  gi.giOn.value = 1;
  gi.giSky.value.forEach((v, i) => v.fromArray(r.outdoor, i * 3));
}

export function reflectRoom(r: { min: number[]; max: number[]; eye: number[]; mean: number } | null) {
  gi.giEye.value.w = 0;
  if (!r) return;
  gi.giBoxA.value.fromArray(r.min);
  gi.giBoxB.value.fromArray(r.max);
  gi.giEye.value.set(r.eye[0], r.eye[1], r.eye[2], 1);
  gi.giMean.value = r.mean;
}
