export interface AuthenticationPrincipal {
    user: { id: string; enterpriseId: string | null; roleId: string; login: string; firstName: string; lastName: string; middleName: string; isActive: boolean };
    role: { id: string; enterpriseId: string | null; name: string; kind: 'system' | 'administrator' | 'custom'; isSystem: boolean };
    permissions: string[];
    sessionId: string;
}
export type AuthenticationState = 'initializing' | 'authenticated' | 'anonymous' | 'unavailable';
export interface LoginRequest { login: string; password: string; rememberMe: boolean; }
