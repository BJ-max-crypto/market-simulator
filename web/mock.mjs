import { execFile } from 'node:child_process';

export function runMock(idea) {
  if (typeof idea !== 'string' || !idea.trim() || idea.length > 1000) {
    throw new RangeError('Enter a fictional idea in 1–1,000 characters.');
  }
  return new Promise((resolve, reject) => {
    const child = execFile('python3', ['-m', 'simulate_engine.cli', '-'], {
      timeout: 15000,
      env: { PATH: process.env.PATH, PYTHONUTF8: '1' },
    }, (error, stdout) => {
      console.info('model=mock tokens=0 estimated_cost_usd=0');
      if (error) return reject(new Error('Mock run failed'));
      try {
        resolve(JSON.parse(stdout));
      } catch {
        reject(new Error('Invalid engine report'));
      }
    });
    child.stdin.on('error', reject);
    child.stdin.end(JSON.stringify({ idea: idea.trim() }));
  });
}
