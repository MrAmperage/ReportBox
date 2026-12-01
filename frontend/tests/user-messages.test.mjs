import test from 'node:test';
import assert from 'node:assert/strict';
import { apiErrorMessage, sessionWarningMessage } from '../src/app/services/user-messages/api-error-message.ts';
import { loginValidationMessage } from '../src/app/services/authentication/login-validation.ts';

test('missing login and password have distinct actionable messages', () => {
    assert.equal(loginValidationMessage(' ', ''), 'Введите логин и пароль.');
    assert.equal(loginValidationMessage(' ', '1234'), 'Введите логин.');
    assert.equal(loginValidationMessage('system', ''), 'Введите пароль.');
    assert.match(loginValidationMessage('a'.repeat(101), '1234'), /Логин слишком длинный/);
    assert.equal(loginValidationMessage(' system ', '1234'), '');
    assert.equal(loginValidationMessage(' Mr.Amperage ', '1234'), '');
});
test('password length is checked in Unicode code points and UTF-8 bytes but copy is human-readable', () => {
    assert.equal(loginValidationMessage('system', '123'), 'Пароль слишком короткий. Введите не менее 4 символов.');
    assert.equal(loginValidationMessage('system', '😀😀😀'), 'Пароль слишком короткий. Введите не менее 4 символов.');
    assert.equal(loginValidationMessage('system', '😀😀😀😀'), '');
    assert.equal(loginValidationMessage('system', 'x'.repeat(1024)), '');
    assert.equal(loginValidationMessage('system', '😀'.repeat(256)), '');
    assert.equal(loginValidationMessage('system', 'x'.repeat(1025)), 'Пароль слишком длинный. Проверьте введённый пароль.');
    assert.equal(loginValidationMessage('system', '😀'.repeat(257)), 'Пароль слишком длинный. Проверьте введённый пароль.');
    assert.equal(loginValidationMessage('system', '    '), ''); // do not trim the password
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
