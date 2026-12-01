/** Shared user-facing copy. Never include a server error body or exception text. */
export type ApiOperation = 'login' | 'read' | 'mutation';
export type ApiFailure = number | 'timeout' | 'unexpected';
export type SessionWarning = 'session_check_failed' | 'logout_unconfirmed' | null;

export function apiErrorMessage(failure: ApiFailure, operation: ApiOperation = 'read'): string {
    const login = operation === 'login';
    const mutation = operation === 'mutation';
    if (failure === 0 || failure === 'timeout') {
        if (mutation) return 'Не удалось получить подтверждение от сервера. Проверьте, сохранились ли изменения, прежде чем повторять действие.';
        if (login) return 'Не удалось получить ответ от сервера. Проверьте подключение и попробуйте войти снова.';
        return 'Не удалось получить ответ от сервера. Проверьте подключение и попробуйте ещё раз.';
    }
    switch (failure) {
        case 400:
            return login ? 'Проверьте введённые логин и пароль.' : 'Проверьте введённые данные.';
        case 401:
            return login ? 'Неверный логин или пароль.' : 'Не удалось подтвердить вход в систему. Войдите снова.';
        case 403:
            return login ? 'Не удалось войти. Обратитесь к администратору.' : 'Действие недоступно. Проверьте свои права или обратитесь к администратору.';
        case 404:
            return login ? 'Не удалось войти. Попробуйте позже.' : 'Запрашиваемые данные не найдены.';
        case 409:
            return 'Не удалось выполнить действие в текущем состоянии данных. Проверьте данные.';
        case 429:
            return login ? 'Слишком много попыток входа. Попробуйте позже.' : 'Слишком много запросов. Попробуйте позже.';
        case 413:
            return login ? 'Проверьте длину логина и пароля.' : 'Слишком большой объём данных. Уменьшите его и попробуйте снова.';
        default:
            if (mutation) return 'Не удалось подтвердить выполнение действия. Проверьте данные перед повторной попыткой.';
            return login ? 'Не удалось войти. Попробуйте позже.' : 'Не удалось выполнить действие. Попробуйте позже.';
    }
}

export function sessionWarningMessage(warning: SessionWarning): string {
    switch (warning) {
        case 'session_check_failed':
            return 'Не удалось проверить вход в систему. Проверьте подключение и попробуйте войти снова.';
        case 'logout_unconfirmed':
            return 'Не удалось подтвердить выход из системы. Проверьте подключение и обновите страницу. Если вход сохранился, повторите выход.';
        default:
            return '';
    }
}
