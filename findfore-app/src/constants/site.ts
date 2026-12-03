import { Platform } from 'react-native';

/**
 * The web address links point to: PlusFore's own domain. Links to games, opens, championships and
 * profiles land on the website, which forwards them to the app.
 */
export const SITE_HOST = 'getplusfore.app';
export const SITE_URL = `https://${SITE_HOST}`;

/**
 * Where the web app lives. The website forwards links here, and the phone apps call its server
 * routes. Change it with `python3 findfore/set-app-host.py <host>`, which also updates the website.
 */
export const APP_HOST = 'findfore-app.vercel.app';

/** Where the app's own server routes live: the same site on the web, the live server on the apps */
const API_HOST = `https://${APP_HOST}`;
export const apiUrl = (path: string) => (Platform.OS === 'web' ? path : `${API_HOST}${path}`);
