import {chamar, sql} from './supabase-local.mjs';

export async function iniciarComLoginPorEmail(iniciar, reiniciar, requisitar = chamar) {
  async function conferir({chave}) {
    const resposta = await requisitar('/auth/v1/settings', chave, undefined, chave, 'GET');
    if (!resposta.ok) throw Error('Falha ao consultar a configuração do login (HTTP ' + resposta.status + ').');
    const dados = await resposta.json();
    if (typeof dados?.external?.email !== 'boolean' || typeof dados.disable_signup !== 'boolean') {
      throw Error('O Supabase não informou a configuração do provedor de e-mail e do cadastro público.');
    }
    return dados.external.email && dados.disable_signup;
  }
  let cfg = iniciar();
  if (await conferir(cfg)) return cfg;
  cfg = reiniciar();
  if (!await conferir(cfg)) throw Error('Confira no projeto de homologação se o login por e-mail está ativo e o cadastro público fechado.');
  return cfg;
}

export async function abrirSessaoDeTeste({perfil, password, chave, admin, recuperar}, requisitar = chamar, consultar = sql) {
  if (!['gestor', 'consulta','admin'].includes(perfil) || typeof password !== 'string' || password.length < 16) {
    throw Error('Credencial de homologação inválida.');
  }
  const email = perfil + '@facilities.invalid';
  const login = () => requisitar('/auth/v1/token?grant_type=password', chave, {email, password});
  const inicial = await login();
  if (inicial.ok) return inicial.json();

  const erro = await inicial.json().catch(() => ({}));
  const codigo = erro?.error_code ?? erro?.code;
  if (![400, 401, 422].includes(inicial.status) || codigo !== 'invalid_credentials') {
    const detalhe = typeof codigo === 'string' && /^[a-z_]{1,80}$/.test(codigo) ? ', ' + codigo : '';
    throw Error('O serviço de login recusou a tentativa para ' + email + ' (HTTP ' + inicial.status + detalhe + ').');
  }

  const id = consultar("SELECT id FROM auth.users WHERE email='" + email + "' AND deleted_at IS NULL;");
  if (id) {
    if (!/^[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}$/i.test(id)) throw Error('Identidade de teste inválida.');
    if (!recuperar) {
      const erroSenha = Error('A conta ' + email + ' já existe com outra senha.');
      erroSenha.exitCode = {gestor:21,consulta:22,admin:23}[perfil];
      throw erroSenha;
    }
    const atualizado = await requisitar('/auth/v1/admin/users/' + id, admin, {password}, admin, 'PUT');
    if (!atualizado.ok) throw Error('O Supabase recusou a recuperação de ' + email + ' (HTTP ' + atualizado.status + ').');
  } else {
    const criado = await requisitar('/auth/v1/admin/users', admin, {email, password, email_confirm: true});
    if (!criado.ok) throw Error('O Supabase recusou o cadastro de ' + email + ' (HTTP ' + criado.status + ').');
  }
  const final = await login();
  if (!final.ok) throw Error('O Supabase não confirmou o login de ' + email + ' (HTTP ' + final.status + ').');
  const sessao = await final.json();
  if (id && sessao.user.id !== id) throw Error('O login retornou uma identidade diferente da conta recuperada.');
  return sessao;
}
