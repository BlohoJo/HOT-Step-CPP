// Match dataroot/paths.ts profileDir and RESTART_MARKER_FILE.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export function restartMarker(env = process.env, platform = process.platform, home = os.homedir(), paths = path) {
  const profile = env.HOT_STEP_PROFILE_DIR ? paths.resolve(env.HOT_STEP_PROFILE_DIR)
    : platform === 'win32' ? paths.join(env.LOCALAPPDATA || paths.join(home, 'AppData', 'Local'), 'HOT-Step')
    : platform === 'darwin' ? paths.join(home, 'Library', 'Application Support', 'HOT-Step')
    : paths.join(env.XDG_CONFIG_HOME || paths.join(home, '.config'), 'hot-step');
  return paths.join(profile, 'restart-requested');
}

/** True when this file is the script node was started with. import.meta.url is the
 *  real path (node resolves symlinks for ES modules), so argv[1] must be too, or an
 *  install reached through a symlinked folder prints nothing and the launcher stops. */
function isMain(argv1) {
  if (!argv1) return false;
  let real = path.resolve(argv1);
  try { real = fs.realpathSync(real); } catch { /* keep the resolved path */ }
  return real === fileURLToPath(import.meta.url);
}

if (isMain(process.argv[1])) {
  process.stdout.write(restartMarker() + '\n');
}
