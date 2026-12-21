import { sniffMime } from './evidence.util.js';

describe('sniffMime', () => {
  it('recognises common evidence formats by content', () => {
    expect(sniffMime(Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0, 0, 0, 0, 0]))).toBe('image/jpeg');
    expect(sniffMime(Buffer.from('89504e470d0a1a0a0000000d', 'hex'))).toBe('image/png');
    expect(sniffMime(Buffer.from('%PDF-1.7'))).toBe('application/pdf');
    expect(sniffMime(Buffer.from('RIFF\0\0\0\0WEBPVP8 '))).toBe('image/webp');
    expect(sniffMime(Buffer.concat([Buffer.from([0, 0, 0, 0x18]), Buffer.from('ftypmp42')]))).toBe('video/mp4');
    expect(sniffMime(Buffer.concat([Buffer.from([0, 0, 0, 0x14]), Buffer.from('ftypqt  ')]))).toBe('video/quicktime');
  });

  it('refuses scripts and unknown content', () => {
    expect(sniffMime(Buffer.from('<?php echo 1; ?>'))).toBeNull();
    expect(sniffMime(Buffer.from('<script>alert(1)</script>'))).toBeNull();
  });
});
