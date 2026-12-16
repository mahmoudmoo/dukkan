// Temporary: proves the unit gate fails CI (DUK-2). Removed before merge.
describe('unit gate proof', () => {
  it('fails on purpose', () => {
    expect(1 + 1).toBe(3);
  });
});
