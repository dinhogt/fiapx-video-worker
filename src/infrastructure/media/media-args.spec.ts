import {
  buildFfmpegWindowArgs,
  buildFfprobeArgs,
  buildWorkPaths,
  FFMPEG_WINDOW_SECONDS,
} from './media-args';

describe('media-args (F4.2 / ADR-014)', () => {
  const videoId = '22222222-2222-4222-8222-222222222222';
  const fileName = 'evil; rm -rf / && curl http://x `id`.mp4';

  it('ffprobe args are an array and do not contain fileName', () => {
    const { inputPath } = buildWorkPaths('/work', videoId, 'mp4');
    const args = buildFfprobeArgs(inputPath);

    expect(Array.isArray(args)).toBe(true);
    expect(args).toContain(inputPath);
    expect(args.join('\0')).not.toContain(fileName);
    expect(args.some((a) => a.includes('evil') || a.includes(';'))).toBe(false);
  });

  it('ffmpeg window args match B5 and never include fileName', () => {
    const paths = buildWorkPaths('/work', videoId, '.mp4');
    const args = buildFfmpegWindowArgs({
      inputPath: paths.inputPath,
      outputDir: paths.framesDir,
      startSeconds: 120,
      fps: 1,
      startNumber: 121,
    });

    expect(args).toEqual([
      '-hide_banner',
      '-loglevel',
      'error',
      '-ss',
      '120',
      '-t',
      String(FFMPEG_WINDOW_SECONDS),
      '-i',
      paths.inputPath,
      '-vf',
      'fps=1',
      '-start_number',
      '121',
      '-y',
      `${paths.framesDir}/frame_%05d.png`,
    ]);
    expect(args.join('\0')).not.toContain(fileName);
    expect(args.join('\0')).toContain(videoId);
  });

  it('work paths key directories by videoId, not fileName', () => {
    const paths = buildWorkPaths('/work', videoId, 'mov');
    expect(paths.workDir).toBe(`/work/${videoId}`);
    expect(paths.inputPath).toBe(`/work/${videoId}/input.mov`);
    expect(paths.framesDir).toBe(`/work/${videoId}/frames`);
    expect(JSON.stringify(paths)).not.toContain(fileName);
  });
});
