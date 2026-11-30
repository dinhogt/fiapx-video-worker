import { spawn } from 'node:child_process';

export type ProcessRunSuccess = {
  ok: true;
  stdout: string;
  stderr: string;
  exitCode: number;
};

export type ProcessRunFailure = {
  ok: false;
  code: 'TIMEOUT' | 'SPAWN_ERROR' | 'NON_ZERO_EXIT';
  stdout: string;
  stderr: string;
  exitCode: number | null;
  signal: NodeJS.Signals | null;
};

export type ProcessRunResult = ProcessRunSuccess | ProcessRunFailure;

export type RunProcessOptions = {
  timeoutMs: number;
  cwd?: string;
  env?: NodeJS.ProcessEnv;
};

/**
 * Runs an external binary via `spawn` with an argv array (`shell: false`).
 * On timeout the process is killed with SIGKILL (ADR-014 / B5).
 */
export function runProcess(
  command: string,
  args: readonly string[],
  options: RunProcessOptions,
): Promise<ProcessRunResult> {
  return new Promise((resolve) => {
    let stdout = '';
    let stderr = '';
    let timedOut = false;
    let settled = false;
    const timerBox: { id?: NodeJS.Timeout } = {};

    const finish = (result: ProcessRunResult): void => {
      if (settled) {
        return;
      }
      settled = true;
      if (timerBox.id !== undefined) {
        clearTimeout(timerBox.id);
      }
      resolve(result);
    };

    let child;
    try {
      child = spawn(command, [...args], {
        shell: false,
        cwd: options.cwd,
        env: options.env,
        stdio: ['ignore', 'pipe', 'pipe'],
      });
    } catch (error: unknown) {
      finish({
        ok: false,
        code: 'SPAWN_ERROR',
        stdout: '',
        stderr: error instanceof Error ? error.message : String(error),
        exitCode: null,
        signal: null,
      });
      return;
    }

    timerBox.id = setTimeout(() => {
      timedOut = true;
      child.kill('SIGKILL');
    }, options.timeoutMs);
    // Allow the Node event loop to exit if the caller abandons the promise in tests.
    timerBox.id.unref();

    child.stdout?.setEncoding('utf8');
    child.stderr?.setEncoding('utf8');
    child.stdout?.on('data', (chunk: string) => {
      stdout += chunk;
    });
    child.stderr?.on('data', (chunk: string) => {
      stderr += chunk;
    });

    child.on('error', (error: Error) => {
      finish({
        ok: false,
        code: 'SPAWN_ERROR',
        stdout,
        stderr: error.message,
        exitCode: null,
        signal: null,
      });
    });

    child.on('close', (exitCode, signal) => {
      if (timedOut || signal === 'SIGKILL') {
        finish({
          ok: false,
          code: 'TIMEOUT',
          stdout,
          stderr,
          exitCode,
          signal: signal ?? 'SIGKILL',
        });
        return;
      }
      if (exitCode === 0) {
        finish({ ok: true, stdout, stderr, exitCode: 0 });
        return;
      }
      finish({
        ok: false,
        code: 'NON_ZERO_EXIT',
        stdout,
        stderr,
        exitCode,
        signal,
      });
    });
  });
}
