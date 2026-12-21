/* MIRA — Interfaz de recuperación de contraseña (usa adminLoginFormInline de app.js) (extraído de app.js el 2026-12-21; se carga después de app.js). */
(function configurarInterfazRecuperacion() {
    const loginView = document.getElementById('adminLoginFormInline');
    const recoveryView = document.getElementById('passwordRecoveryView');
    const forgotBtn = document.getElementById('forgotPasswordBtn');
    const closeRecoveryBtn = document.getElementById('closePasswordRecoveryBtn');
    const backBtn = document.getElementById('backToLoginBtn');
    const continueBtn = document.getElementById('recoveryContinueBtn');
    const notice = document.getElementById('recoveryActionNotice');

    function showLogin() {
        if (!loginView || !recoveryView) return;
        recoveryView.classList.add('hidden');
        loginView.classList.remove('hidden');
        if (notice) { notice.classList.add('hidden'); notice.textContent = ''; }
    }

    function showRecovery() {
        if (!loginView || !recoveryView) return;
        loginView.classList.add('hidden');
        recoveryView.classList.remove('hidden');
        if (notice) { notice.classList.add('hidden'); notice.textContent = ''; }
        const nameField = document.getElementById('recoveryFullName');
        if (nameField) nameField.focus();
    }

    if (forgotBtn) forgotBtn.addEventListener('click', showRecovery);
    if (closeRecoveryBtn) closeRecoveryBtn.addEventListener('click', showLogin);
    if (backBtn) backBtn.addEventListener('click', showLogin);

    if (continueBtn) continueBtn.addEventListener('click', () => {
        const name = document.getElementById('recoveryFullName')?.value.trim() || '';
        const email = document.getElementById('recoveryEmail')?.value.trim() || '';
        const password = document.getElementById('recoveryNewPassword')?.value || '';
        const confirmation = document.getElementById('recoveryConfirmPassword')?.value || '';
        const emailValid = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);

        let message = '';
        if (!name || !email || !password || !confirmation) {
            message = 'Completa todos los campos para continuar.';
        } else if (!emailValid) {
            message = 'Escribe un correo electrónico válido.';
        } else if (password.length < 8) {
            message = 'La nueva contraseña debe tener al menos 8 caracteres.';
        } else if (password !== confirmation) {
            message = 'Las contraseñas no coinciden.';
        } else {
            message = 'La interfaz está lista. El cambio de contraseña aún no está conectado al servicio de autenticación, por lo que tus credenciales actuales no se han modificado.';
        }

        if (notice) {
            notice.textContent = message;
            notice.classList.remove('hidden');
        }
    });
})();
