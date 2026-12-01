import crypto from 'crypto';
import os from 'os';
import { execSync } from 'child_process';
import fs from 'fs';

function tryExec(cmd: string): string {
  try {
    return execSync(cmd, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  } catch {
    return '';
  }
}

export function getHardwareId(): string {
  const platform = os.platform();
  let rawId = '';

  if (platform === 'win32') {
    const regOut = tryExec(
      'reg query "HKEY_LOCAL_MACHINE\\SOFTWARE\\Microsoft\\Cryptography" /v MachineGuid'
    );
    const match = regOut.match(/MachineGuid\s+REG_SZ\s+([^\r\n]+)/i);
    rawId = match ? match[1].trim() : '';
  } else if (platform === 'darwin') {
    const ioregOut = tryExec('ioreg -rd1 -c IOPlatformExpertDevice | grep IOPlatformUUID');
    const match = ioregOut.match(/"IOPlatformUUID"\s*=\s*"([^"]+)"/);
    rawId = match ? match[1].trim() : '';
  } else if (platform === 'linux') {
    if (fs.existsSync('/etc/machine-id')) {
      rawId = fs.readFileSync('/etc/machine-id', 'utf8').trim();
    }
  }

  const fingerprintSource = `${platform}:${rawId || os.hostname()}:${os.arch()}`;
  return crypto.createHash('sha256').update(fingerprintSource).digest('hex');
}
