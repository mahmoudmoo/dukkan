import { UploadsDisabledError } from './blob-storage';

describe('UploadsDisabledError', () => {
  it('names the missing variable, never a value', () => {
    const error = new UploadsDisabledError();

    expect(error.name).toBe('UploadsDisabledError');
    expect(error.message).toContain('BLOB_READ_WRITE_TOKEN');
  });
});
