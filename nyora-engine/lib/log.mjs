const tty = process.stderr.isTTY;
const paint = (code, text) => (tty ? `\u001b[${code}m${text}\u001b[0m` : text);

export const log = {
  step: (text) => console.error(paint('1;36', '==> ') + text),
  info: (text) => console.error('    ' + text),
  ok: (text) => console.error(paint('32', '  ✓ ') + text),
  warn: (text) => console.error(paint('33', '  ! ') + text),
  fail: (text) => console.error(paint('31', '  ✗ ') + text),
};

export class UsageError extends Error {}
export class CheckFailed extends Error {
  constructor(problems) {
    super(`${problems.length} problem${problems.length === 1 ? '' : 's'}`);
    this.problems = problems;
  }
}
