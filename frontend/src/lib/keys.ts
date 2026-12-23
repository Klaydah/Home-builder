/** Пише ли човекът в поле. Отметки и плъзгачи не се броят: след тях клавишите за ходене трябва да работят. */
export function typing() {
  const el = document.activeElement as HTMLInputElement | null;
  return !!el && (/^(SELECT|TEXTAREA)$/.test(el.tagName) || (el.tagName === 'INPUT' && !/^(range|checkbox|radio|button|file)$/.test(el.type)));
}
