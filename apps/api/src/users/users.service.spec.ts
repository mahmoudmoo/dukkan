import { UnauthorizedException } from '@nestjs/common';

import { UsersService } from './users.service';

import type { UserRecord, UsersRepository } from './users.repository';

const user: UserRecord = {
  id: 'user_1',
  email: 'mona@dukkan.test',
  name: 'Mona Adel',
  passwordHash: '$argon2id$secret',
  role: 'CUSTOMER',
};

function makeService(found: UserRecord | null) {
  const findById = jest.fn().mockResolvedValue(found);
  return { service: new UsersService({ findById } as unknown as UsersRepository), findById };
}

describe('UsersService.me', () => {
  it('returns the token user without the password hash', async () => {
    const { service, findById } = makeService(user);

    await expect(service.me({ userId: 'user_1', role: 'CUSTOMER' })).resolves.toEqual({
      id: 'user_1',
      email: 'mona@dukkan.test',
      name: 'Mona Adel',
      role: 'CUSTOMER',
    });
    expect(findById).toHaveBeenCalledWith('user_1');
  });

  it('answers 401 when the user was deleted after the token was issued', async () => {
    const { service } = makeService(null);

    await expect(service.me({ userId: 'gone', role: 'CUSTOMER' })).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
  });
});
