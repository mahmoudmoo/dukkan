import type { Me } from '@dukkan/shared';

import type { UserRecord } from './users.repository';

/** Maps a user row to the public `/me` shape. `passwordHash` is dropped here, by construction. */
export function toMe(user: UserRecord): Me {
  return { id: user.id, name: user.name, email: user.email, role: user.role };
}
