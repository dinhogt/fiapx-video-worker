import { EventEmitter } from 'node:events';
import type { ChildProcessWithoutNullStreams } from 'node:child_process';
import { runProcess } from './process-executor';

jest.mock('node:child_process', () => {
  const actual = jest.requireActual<typeof import('node:child_process')>('node:child_process');
  return {
    ...actual,
    spawn: jest.fn((...args: Parameters<typeof actual.spawn>) => actual.spawn(...args)),
  };
});

import { spawn } from 'node:child_process';

const mockedSpawn = spawn as jest.MockedFunction<typeof spawn>;

function makeStream(): EventEmitter & { setEncoding: (enc: BufferEncoding) => void } {
  const stream = new EventEmitter() as EventEmitter & {
    setEncoding: (enc: BufferEncoding) => void;
  };
  stream.setEncoding = jest.fn();
  return stream;
}

function makeFakeChild(overrides?: {
  stdout?: ReturnType<typeof makeStream> | null;
  stderr?: ReturnType<typeof makeStream> | null;
}): { child: ChildProcessWithoutNullStreams; kill: jest.Mock } {
  const child = new EventEmitter() as ChildProcessWithoutNullStreams;
  child.stdout = (overrides && 'stdout' in overrides
    ? overrides.stdout
    : makeStream()) as ChildProcessWithoutNullStreams['stdout'];
  child.stderr = (overrides && 'stderr' in overrides
    ? overrides.stderr
    : makeStream()) as ChildProcessWithoutNullStreams['stderr'];
  const kill = jest.fn(() => true);
  child.kill = kill;
  return { child, kill };
}

describe('runProcess (F4.2 / ADR-014)', () => {
  afterEach(() => {
    mockedSpawn.mockReset();
    mockedSpawn.mockImplementation(
      (...args: Parameters<typeof spawn>) =>
        jest.requireActual<typeof import('node:child_process')>('node:child_process').spawn(...args),
    );
  });

  it('passes argv literally without shell expansion (shell: false)', async () => {
    const result = await runProcess('/bin/echo', ['hello;world && true'], {
      timeoutMs: 5_000,
    });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.stdout.trim()).toBe('hello;world && true');
    }
    expect(mockedSpawn).toHaveBeenCalledWith(
      '/bin/echo',
      ['hello;world && true'],
      expect.objectContaining({ shell: false }),
    );
  });

  it('returns stdout on success', async () => {
    const result = await runProcess(process.execPath, ['-e', 'process.stdout.write("hello")'], {
      timeoutMs: 5_000,
    });
    expect(result).toEqual({
      ok: true,
      stdout: 'hello',
      stderr: '',
      exitCode: 0,
    });
  });

  it('TIMEOUT + SIGKILL kills a long-running process', async () => {
    const started = Date.now();
    const result = await runProcess(
      process.execPath,
      ['-e', 'setInterval(() => {}, 1000)'],
      { timeoutMs: 200 },
    );
    const elapsed = Date.now() - started;

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.code).toBe('TIMEOUT');
      expect(result.signal === 'SIGKILL' || result.exitCode !== 0).toBe(true);
    }
    expect(elapsed).toBeLessThan(5_000);
  });

  it('maps non-zero exit', async () => {
    const result = await runProcess(process.execPath, ['-e', 'process.exit(7)'], {
      timeoutMs: 5_000,
    });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.code).toBe('NON_ZERO_EXIT');
      expect(result.exitCode).toBe(7);
    }
  });

  it('maps spawn errors for missing binaries', async () => {
    const result = await runProcess('/nonexistent/binary-fiapx-f42', [], {
      timeoutMs: 1_000,
    });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.code).toBe('SPAWN_ERROR');
    }
  });

  it('maps synchronous spawn failures', async () => {
    mockedSpawn.mockImplementationOnce(() => {
      throw new Error('sync spawn boom');
    });
    const result = await runProcess('any', [], { timeoutMs: 1_000 });
    expect(result).toEqual({
      ok: false,
      code: 'SPAWN_ERROR',
      stdout: '',
      stderr: 'sync spawn boom',
      exitCode: null,
      signal: null,
    });
  });

  it('stringifies non-Error synchronous spawn failures', async () => {
    mockedSpawn.mockImplementationOnce(() => {
      // eslint-disable-next-line @typescript-eslint/only-throw-error -- intentional non-Error path
      throw 'raw-fail';
    });
    const result = await runProcess('any', [], { timeoutMs: 1_000 });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.stderr).toBe('raw-fail');
    }
  });

  it('treats close with SIGKILL as TIMEOUT even without timer', async () => {
    const { child } = makeFakeChild();
    mockedSpawn.mockReturnValueOnce(child);

    const pending = runProcess('fake', ['a'], { timeoutMs: 60_000 });
    child.emit('close', null, 'SIGKILL');

    const result = await pending;
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.code).toBe('TIMEOUT');
      expect(result.signal).toBe('SIGKILL');
    }
  });

  it('ignores duplicate close/error after settle', async () => {
    const { child } = makeFakeChild();
    mockedSpawn.mockReturnValueOnce(child);

    const pending = runProcess('fake', [], { timeoutMs: 60_000 });
    child.emit('close', 0, null);
    child.emit('close', 1, null);
    child.emit('error', new Error('late'));

    const result = await pending;
    expect(result).toEqual({ ok: true, stdout: '', stderr: '', exitCode: 0 });
  });

  it('collects stderr chunks and handles null stdio streams', async () => {
    const stderr = makeStream();
    const { child } = makeFakeChild({ stdout: null, stderr });
    mockedSpawn.mockReturnValueOnce(child);

    const pending = runProcess('fake', [], { timeoutMs: 60_000 });
    stderr.emit('data', 'boom-err');
    child.emit('close', 2, null);

    const result = await pending;
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.code).toBe('NON_ZERO_EXIT');
      expect(result.stderr).toBe('boom-err');
      expect(result.exitCode).toBe(2);
    }
  });

  it('defaults TIMEOUT signal to SIGKILL when close omits it after timer', async () => {
    const { child, kill } = makeFakeChild();
    mockedSpawn.mockReturnValueOnce(child);

    const pending = runProcess('fake', [], { timeoutMs: 20 });
    await new Promise((r) => setTimeout(r, 40));
    expect(kill).toHaveBeenCalledWith('SIGKILL');
    child.emit('close', null, null);

    const result = await pending;
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.code).toBe('TIMEOUT');
      expect(result.signal).toBe('SIGKILL');
    }
  });
});
