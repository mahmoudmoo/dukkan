import { JPEG_BYTES, PDF_BYTES, PNG_BYTES, WEBP_BYTES } from '../../test/fixtures/images';
import { detectImageType } from './image-signature';

describe('detectImageType', () => {
  it.each([
    ['JPEG', JPEG_BYTES, { contentType: 'image/jpeg', extension: 'jpg' }],
    ['PNG', PNG_BYTES, { contentType: 'image/png', extension: 'png' }],
    ['WebP', WEBP_BYTES, { contentType: 'image/webp', extension: 'webp' }],
  ])('recognises %s by its magic bytes', (_name, bytes, expected) => {
    expect(detectImageType(bytes)).toEqual(expected);
  });

  it.each([
    ['a PDF', PDF_BYTES],
    ['HTML', Buffer.from('<!doctype html><script>alert(1)</script>')],
    ['a GIF', Buffer.from('GIF89a......')],
    ['a RIFF file that is not WebP (WAV)', Buffer.from('RIFF\x24\x00\x00\x00WAVEfmt ')],
    ['an empty file', Buffer.alloc(0)],
    ['a truncated PNG header', PNG_BYTES.subarray(0, 4)],
  ])('refuses %s', (_name, bytes) => {
    expect(detectImageType(bytes)).toBeUndefined();
  });
});
