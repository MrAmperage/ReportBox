/** Shared credential checks; the backend remains the source of truth. */
export const loginValid = (login: string): boolean => /^[A-Za-z0-9._@-]{3,100}$/.test(login.trim());

export function passwordValidationMessage(password: string): string {
    if (!password) return 'Введите пароль.';
    if (Array.from(password).length < 4) return 'Пароль слишком короткий. Введите не менее 4 символов.';
    // Do not trim or normalize a password. Do not expose byte limits to the user.
    if (new TextEncoder().encode(password).length > 1024) return 'Пароль слишком длинный. Проверьте введённый пароль.';
    if (password.includes('\0')) return 'Пароль содержит недопустимые символы.';
    return '';
}
export function passwordConfirmationMessage(password: string, confirmation: string): string {
    return password === confirmation ? '' : 'Пароли не совпадают.';
}
export function newPasswordValidationMessage(password: string, confirmation: string): string {
    return passwordValidationMessage(password) || passwordConfirmationMessage(password, confirmation);
}
export function loginValidationMessage(login: string, password: string): string {
    const normalizedLogin = login.trim();
    if (!normalizedLogin && !password) return 'Введите логин и пароль.';
    if (!normalizedLogin) return 'Введите логин.';
    if (normalizedLogin.length > 100) return 'Логин слишком длинный. Введите не более 100 символов.';
    return passwordValidationMessage(password);
}
