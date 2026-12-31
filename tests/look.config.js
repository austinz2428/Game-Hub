import base from '../playwright.config.js';
export default { ...base, testDir: 'site', testMatch: '*.look.js' };
