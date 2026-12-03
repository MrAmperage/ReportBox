import { usersSource } from './users.source';
import { rolesSource, permissionsSource } from './roles.source';

export const authenticationSources = [usersSource, rolesSource, permissionsSource] as const;
