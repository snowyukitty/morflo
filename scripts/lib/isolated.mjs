import { mkdir } from "node:fs/promises";
import { join, resolve } from "node:path";

/** Another identifier keeps an isolated build apart from an installed Morflo. */
export const isolatedIdentifier = "com.morflo.desktop.isolated";

/**
 * Settings, web storage, previews and recovery records below one folder, so a
 * run can never read or change those of an installed Morflo.
 */
export async function isolatedEnvironment(root) {
  const webview = join(resolve(root), "webview");
  const temporary = join(resolve(root), "temp");
  await Promise.all([webview, temporary].map((path) => mkdir(path, { recursive: true })));
  return {
    ...process.env,
    TEMP: temporary,
    TMP: temporary,
    WEBVIEW2_USER_DATA_FOLDER: webview,
  };
}
