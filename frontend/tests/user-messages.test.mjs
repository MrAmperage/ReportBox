import test from 'node:test';
import assert from 'node:assert/strict';
import { apiErrorMessage, sessionWarningMessage } from '../src/app/services/user-messages/api-error-message.ts';
import { loginValidationMessage, loginValid, newPasswordValidationMessage, passwordValidationMessage } from '../src/app/services/authentication/login-validation.ts';

test('missing login and password have distinct actionable messages', () => {
    assert.equal(loginValidationMessage(' ', ''), 'Введите логин и пароль.');
    assert.equal(loginValidationMessage(' ', '1234'), 'Введите логин.');
    assert.equal(loginValidationMessage('system', ''), 'Введите пароль.');
    assert.match(loginValidationMessage('a'.repeat(101), '1234'), /Логин слишком длинный/);
    assert.equal(loginValidationMessage(' system ', '1234'), '');
    assert.equal(loginValidationMessage(' Mr.Amperage ', '1234'), '');
});
test('all credential forms share Unicode and byte limits, safe messages and exact passwords', () => {
    const short = 'Пароль слишком короткий. Введите не менее 4 символов.';
    const long = 'Пароль слишком длинный. Проверьте введённый пароль.';
    for (const [password, message] of [
        ['', 'Введите пароль.'], ['123', short], ['abc', short], ['😀😀😀', short],
        ['😀'.repeat(257), long], ['x'.repeat(1025), long], ['12\u000034', 'Пароль содержит недопустимые символы.'],
        ['1234', ''], ['😀😀😀😀', ''], ['x'.repeat(1024), ''], ['😀'.repeat(256), ''], ['    ', ''],
    ]) {
        assert.equal(passwordValidationMessage(password), message);
        assert.equal(loginValidationMessage('system', password), message);
        assert.equal(newPasswordValidationMessage(password, password), message);
    }
    assert.equal(newPasswordValidationMessage('1234', '1235'), 'Пароли не совпадают.');
    assert.equal(loginValid(' Mr.Amperage '), true);
    assert.equal(loginValid('MR.AMPERAGE'), true);
    assert.equal(loginValid('Mr.Аmperage'), false);
    assert.equal(passwordValidationMessage(' абв'), '');
    assert.equal(loginValid('абв'), false);
    assert.equal(loginValid('a'.repeat(101)), false);
});
test('authentication errors are specific to the action', () => {
    assert.equal(apiErrorMessage(401, 'login'), 'Неверный логин или пароль.');
    assert.match(apiErrorMessage(401, 'read'), /Войдите снова/);
    assert.match(apiErrorMessage(403, 'mutation'), /Проверьте свои права/);
    assert.match(apiErrorMessage(429, 'login'), /попыток входа/);
    assert.doesNotMatch(apiErrorMessage(409, 'mutation'), /уже существует/);
});
test('network and unknown mutation failures do not assert that nothing was saved', () => {
    for (const failure of [0, 'timeout', 500, 503, 'unexpected']) {
        assert.match(apiErrorMessage(failure, 'mutation'), /[Пп]роверьте/);
        assert.doesNotMatch(apiErrorMessage(failure, 'mutation'), /HTTP|SQL|Exception|\b50[03]\b/);
    }
    assert.match(apiErrorMessage(0, 'login'), /подключение/);
    assert.match(apiErrorMessage('timeout', 'read'), /ответ от сервера/);
});
test('all supported and unknown errors produce non-technical safe messages', () => {
    for (const action of ['login', 'read', 'mutation']) {
        for (const failure of [0, 400, 401, 403, 404, 409, 413, 429, 500, 502, 503, 599, 'timeout', 'unexpected']) {
            const message = apiErrorMessage(failure, action);
            assert.ok(message.length > 0);
            assert.doesNotMatch(message, /HTTP|SQLSTATE|invalid_input|internal_error|Unauthorized|Exception|байт/);
        }
    }
});
test('failed verification and unconfirmed logout have different warnings', () => {
    assert.equal(sessionWarningMessage(null), '');
    assert.match(sessionWarningMessage('session_check_failed'), /проверить вход/);
    assert.match(sessionWarningMessage('logout_unconfirmed'), /подтвердить выход/);
    assert.notEqual(sessionWarningMessage('session_check_failed'), sessionWarningMessage('logout_unconfirmed'));
});
