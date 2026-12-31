// The session of whoever is signed in (st_...). API keys are for other software, and do not open the dashboard.
const KEY = 'freecommerce_api_key';
const THEME = 'freecommerce_theme';

export const getKey = () => {
  const key = localStorage.getItem(KEY) ?? '';
  return key.startsWith('st_') ? key : '';
};
export const setKey = (key: string) => localStorage.setItem(KEY, key);
export const clearKey = () => localStorage.removeItem(KEY);

/** Tells the open dashboard that the store no longer accepts its key. */
export const signedOut = () => window.dispatchEvent(new Event('signed-out'));

export const isDark = () => document.documentElement.classList.contains('dark');
export function toggleTheme() {
  const dark = document.documentElement.classList.toggle('dark');
  localStorage.setItem(THEME, dark ? 'dark' : 'light');
  return dark;
}
