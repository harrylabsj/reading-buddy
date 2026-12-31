import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { isAbsolute } from 'node:path';
import { pathToFileURL } from 'node:url';

// Resolve the default HTTPS handler locally, without opening a URL or placing the
// report path in executable code. HTML files may otherwise be assigned to an editor.
const browserId = `ObjC.import('AppKit');
const app = $.NSWorkspace.sharedWorkspace.URLForApplicationToOpenURL($.NSURL.URLWithString('https://example.invalid/'));
ObjC.unwrap($.NSBundle.bundleWithURL(app).bundleIdentifier)`;

export async function openLocalReport(file, { platform = process.platform, run = promisify(execFile) } = {}) {
  if (!isAbsolute(file) || !/\.html?$/i.test(file)) return false;
  const options = { shell: false, timeout: 10000, windowsHide: true };
  try {
    if (platform === 'darwin') {
      const { stdout } = await run('/usr/bin/osascript', ['-l', 'JavaScript', '-e', browserId], options);
      const id = stdout.trim();
      if (!/^[a-zA-Z0-9][a-zA-Z0-9.-]+$/.test(id)) return false;
      await run('/usr/bin/open', ['-b', id, pathToFileURL(file).href], options);
    } else {
      await run(platform === 'win32' ? 'explorer.exe' : 'xdg-open', [file], options);
    }
    return true;
  } catch {
    // A private file is still available even when the host has no GUI.
    return false;
  }
}
