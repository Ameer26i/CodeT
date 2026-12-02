try {
  const theme = localStorage.getItem('ct-theme')
    ?? (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
  const language = localStorage.getItem('ct-lang') === 'ar' ? 'ar' : 'en';

  document.documentElement.classList.toggle('dark', theme === 'dark');
  document.documentElement.style.colorScheme = theme;
  document.documentElement.lang = language;
  document.documentElement.dir = language === 'ar' ? 'rtl' : 'ltr';
} catch {
  // Theme and language storage can be unavailable in privacy modes.
}
