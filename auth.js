'use strict';

let client;
let authMode = 'login';
let recovering = new URLSearchParams(location.hash.slice(1)).get('type') === 'recovery';
let signedInUser;
let authEvent = 0;
const loginForm = document.getElementById('auth-form');
const accessStatus = document.getElementById('access-status');

function showAccess(message, retry = false) {
  clearTimeout(startupTimeout);
  closeDashboard();
  loginForm.hidden = true;
  $('#password').value = '';
  $('#retry').hidden = !retry;
  $('#exit-access').hidden = !signedInUser || !navigator.onLine;
  accessStatus.textContent = message;
}

function unavailable() {
  showAccess(navigator.onLine
    ? 'Não foi possível acessar os dados. Confira a conexão, o projeto Supabase e a instalação do SQL.'
    : 'Sem internet. Reconecte-se para acessar o Projeto 2031.', true);
}

function showLogin(mode, message = '') {
  showAccess(message);
  authMode = mode;
  loginForm.hidden = false;
  loginForm.inert = false;
  $('#email-label').hidden = $('#email').disabled = mode === 'reset';
  $('#password-label').hidden = $('#password').disabled = mode === 'recover';
  $('#password-label span').textContent = mode === 'reset' ? 'Nova senha' : 'Senha';
  $('#password').autocomplete = mode === 'reset' ? 'new-password' : 'current-password';
  $('#auth-form [type=submit]').textContent = {
    login: 'Entrar', recover: 'Enviar link de recuperação', reset: 'Salvar nova senha'
  }[mode];
  $('#recover').hidden = mode === 'reset';
  $('#recover').textContent = mode === 'login' ? 'Esqueci minha senha' : 'Voltar ao login';
  $(mode === 'reset' ? '#password' : '#email').focus();
}

function sessionChanged(event, session) {
  signedInUser = session?.user;
  if (!navigator.onLine) return unavailable();
  if (!signedInUser) {
    recovering = false;
    $('#email').value = '';
    return showLogin('login', location.hash.includes('error=') ? 'Link inválido ou expirado. Solicite outro.' : '');
  }
  if (event === 'PASSWORD_RECOVERY') recovering = true;
  if (recovering) return showLogin('reset');
  if (store?.user.id === signedInUser.id) return;
  showAccess('Carregando suas áreas…');
  openDashboard(client, signedInUser);
}

async function logout() {
  showAccess('Saindo…');
  try {
    const { error } = await client.auth.signOut({ scope: 'local' });
    if (error) throw error;
  } catch {
    if (!navigator.onLine) return unavailable();
    showAccess('Não foi possível sair da conta. Tente novamente.', true);
  }
}

loginForm.onsubmit = async event => {
  event.preventDefault();
  if (!client || !navigator.onLine) return unavailable();
  const email = $('#email').value.trim();
  const password = $('#password').value;
  const mode = authMode;
  loginForm.inert = true;
  accessStatus.textContent = 'Aguarde…';
  try {
    if (mode === 'recover') {
      const redirectTo = location.origin + location.pathname;
      const { error } = await client.auth.resetPasswordForEmail(email, { redirectTo });
      if (error) throw error;
      showLogin('login', 'Se houver uma conta para este e-mail, você receberá um link de recuperação.');
    } else if (mode === 'reset') {
      const { error } = await client.auth.updateUser({ password });
      if (error) throw error;
      recovering = false;
      await logout();
    } else {
      const { error } = await client.auth.signInWithPassword({ email, password });
      if (error) throw error;
    }
  } catch {
    if (!navigator.onLine) return unavailable();
    accessStatus.textContent = {
      login: 'Não foi possível entrar. Confira o e-mail, a senha e a conexão.',
      recover: 'Não foi possível enviar o link. Tente novamente mais tarde.',
      reset: 'Não foi possível alterar a senha. Confira os requisitos ou solicite outro link.'
    }[mode];
  } finally {
    $('#password').value = '';
    loginForm.inert = false;
  }
};

function connect() {
  const { url, publishableKey } = SUPABASE_CONFIG;
  if (!navigator.onLine) return unavailable();
  if (!/^https:\/\/[a-z0-9.-]+\/?$/i.test(url) || !/^sb_publishable_[\w-]+$/.test(publishableKey)) {
    return showAccess('Configure a URL do projeto e a Publishable Key do Supabase em config.js. Consulte o README.');
  }
  if (!window.supabase || !window.isSecureContext) {
    return showAccess('Não foi possível iniciar o Supabase. Verifique o acesso ao CDN e use HTTPS ou localhost.', true);
  }
  client = window.supabase.createClient(url, publishableKey, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true }
  });
  client.auth.onAuthStateChange((event, session) => {
    // Evita chamadas ao SDK dentro do bloqueio interno do Supabase Auth.
    if (event === 'PASSWORD_RECOVERY') recovering = true;
    const current = ++authEvent;
    setTimeout(() => {
      if (current !== authEvent) return;
      try {
        sessionChanged(event, session);
      } catch {
        startupFailure();
      }
    }, 0);
  });
  $('#recover').onclick = () => showLogin(authMode === 'login' ? 'recover' : 'login');
  $('#logout').onclick = $('#exit-access').onclick = logout;
  $('#retry').onclick = () => location.reload();
  window.addEventListener('offline', unavailable);
  window.addEventListener('online', () => location.reload());
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && store?.revision) refresh();
  });
  setInterval(() => {
    if (store?.revision && !store.live && !document.hidden) refresh();
  }, 30000);
}
