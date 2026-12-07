import Constants from 'expo-constants';

/**
 * Party invite links.
 *
 * Chat apps only turn web links into something tappable, so the invite carries an https link
 * to the web build of the app (EAS Hosting). On Android it opens the app directly once App Links
 * are verified (see android.intentFilters in app.json and public/.well-known/assetlinks.json);
 * otherwise it opens the web join page, which can join from the browser or hand over to the app.
 * Set expo.extra.inviteOrigin in app.json if the site lives somewhere else.
 */
const DEFAULT_ORIGIN = 'https://reelriot.expo.app';

export const inviteOrigin = (): string =>
  ((Constants.expoConfig?.extra as { inviteOrigin?: string } | undefined)?.inviteOrigin ?? DEFAULT_ORIGIN).replace(
    /\/+$/,
    '',
  );

/** The tappable link to a room. */
export const webInviteLink = (code: string) => `${inviteOrigin()}/party/join?code=${encodeURIComponent(code)}`;

/** The same room in the installed app, via its own scheme. */
export const appInviteLink = (code: string) => `reelriot://party/join?code=${encodeURIComponent(code)}`;

export function inviteMessage(code: string) {
  return `Join my ReelRiot party! Room code: ${code}\n${webInviteLink(code)}`;
}
