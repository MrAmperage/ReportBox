/** Login validation copy; the server remains the source of truth for credential policy. */
export function loginValidationMessage(login: string, password: string): string {
    const normalizedLogin = login.trim();
    if (!normalizedLogin && !password) return 'Введите логин и пароль.';
    if (!normalizedLogin) return 'Введите логин.';
    if (normalizedLogin.length > 100) return 'Логин слишком длинный. Введите не более 100 символов.';
    if (!password) return 'Введите пароль.';
    if (Array.from(password).length < 4) return 'Пароль слишком короткий. Введите не менее 4 символов.';
    // The UTF-8 limit protects the backend; bytes are not a user-facing unit.
    if (new TextEncoder().encode(password).length > 1024) return 'Пароль слишком длинный. Проверьте введённый пароль.';
    return '';
}
