import {createHash} from 'node:crypto';
import {readFile, readdir} from 'node:fs/promises';
import path from 'node:path';
import ExcelJS from 'exceljs';
import {normalizar,chaveCliente} from './importar.mjs';

const identificador = partes => createHash('sha256').update(JSON.stringify(partes)).digest('hex');
const chaveOriginal = nome => String(nome ?? '').normalize('NFC').trim().replace(/\s+/g,' ').toLocaleLowerCase('pt-BR');
const corValida = cor => /^#[a-f0-9]{6}$/i.test(cor) ? cor : null;
function confirmacaoHigiene(valor, dia, rede, loja) {
  const chave = [dia,chaveOriginal(rede),chaveOriginal(loja)].join('\n');
  if (valor === chave) return dia;
  try {
    const item = JSON.parse(valor);
    if (item.chave === chave && typeof item.id === 'string' && (typeof item.statusAnterior === 'string' || item.statusAnterior === null))
      return /^\d{4}-\d{2}-\d{2}$/.test(item.dataAtendimento || '') ? item.dataAtendimento : dia;
  } catch {}
  return '';
}

function texto(linha, coluna) {
  const celula = linha.getCell(coluna);
  return String(celula.result ?? celula.text ?? '').trim();
}

// As datas de calendário do Excel são lidas em UTC para não deslocar o dia.
function data(linha, coluna) {
  const celula = linha.getCell(coluna);
  const valor = celula.result ?? celula.value;
  return valor instanceof Date && Number.isFinite(valor.getTime())
    ? valor.toISOString().slice(0,10) : texto(linha,coluna);
}

function colunas(aba, campos, numero = 1) {
  const cabecalho = aba.getRow(numero).values;
  return campos.map(campo => {
    const indice = cabecalho.indexOf(campo);
    if (indice < 1) throw Error('Confira a coluna ' + campo + ' em ' + aba.name + '.');
    return indice;
  });
}

async function planilha(pasta, arquivos, prefixo) {
  const nomes = arquivos.filter(n => normalizar(n).startsWith(prefixo) && n.endsWith('.xlsx'));
  if (nomes.length !== 1) throw Error('Confira a planilha ' + prefixo + ' na pasta Novo Projeto.');
  const livro = new ExcelJS.Workbook();
  await livro.xlsx.readFile(path.join(pasta, nomes[0]));
  return livro;
}

// Só produz sugestões. O nome da cidade, isoladamente, não identifica uma filial.
function comparavel(nome) {
  return normalizar(nome).replace(/^\d+\s*-\s*/, '').replace(/^cacau show\s*-\s*/, '')
    .replace(/\/[a-z]{2}$/, '').replace(/\s+\(?(i|ii|iii|iv|v)\)?$/, '').trim();
}

function sugerir(unidades) {
  const prioridade = ['Regulatório', 'Higienização', 'Facilities'];
  const referencias = [];
  unidades.sort((a,b) => prioridade.indexOf(a.sistema) - prioridade.indexOf(b.sistema)
    || Number(!!b.codigo) - Number(!!a.codigo) || a.id.localeCompare(b.id));
  for (const unidade of unidades) {
    const nome = comparavel(unidade.nome);
    for (const outra of referencias) {
      const mesmaFonte = unidade.sistema === outra.sistema;
      if (mesmaFonte && unidade.codigo && outra.codigo && unidade.codigo !== outra.codigo) continue;
      const mesmoCodigo = mesmaFonte && unidade.codigo && unidade.codigo === outra.codigo;
      if (mesmoCodigo || (nome && nome === comparavel(outra.nome))) unidade.opcoes.push(outra.id);
    }
    if (!unidade.opcoes.length) referencias.push(unidade);
  }
}

export async function lerCadastro(pasta) {
  const arquivos = await readdir(pasta);
  const clientes = new Map();
  function cliente(nome, interno = false) {
    const chave = interno ? 'interno:estoque' : chaveCliente(nome);
    if (!chave) throw Error('Cliente ausente no cadastro.');
    if (!clientes.has(chave)) clientes.set(chave, {
      chave, nome: chave === 'smart-fit' ? 'Smart Fit' : nome, interno, unidades: new Map()
    });
    return clientes.get(chave);
  }

  function adicionar(rede, nome, sistema, aba, linha, codigo = '', redeOriginal = rede) {
    if (!nome || !rede) throw Error('Confira o cliente e a unidade em ' + aba + ', linha ' + linha + '.');
    const grupo = cliente(rede, sistema === 'Estoque');
    const id = identificador([grupo.chave, sistema, codigo, normalizar(nome)]);
    if (!grupo.unidades.has(id)) grupo.unidades.set(id, {id, nome, sistema, codigo, fontes: [], opcoes: [], registros: []});
    const unidade = grupo.unidades.get(id);
    let fonte = unidade.fontes.find(f => f.aba === aba && f.rede === redeOriginal && f.nome === nome);
    if (!fonte) {
      fonte = {aba, rede: redeOriginal, nome, linhas: []};
      unidade.fontes.push(fonte);
    }
    if (linha) fonte.linhas.push(linha);
    return unidade;
  }

  const demandas = await planilha(pasta, arquivos, 'controle de demandas');
  const tabela = demandas.getWorksheet('Demandas');
  const [rede, loja, id, codigo, servico, status, abertura, conclusao] = colunas(tabela,
    ['Cliente', 'Loja', 'ID', 'Código Pavão', 'Tipo de serviço', 'Status', 'Abertura', 'Conclusão']);
  tabela.eachRow((r,n) => {
    if (n <= 1 || (!texto(r,rede) && !texto(r,loja))) return;
    adicionar(texto(r,rede), texto(r,loja), 'Facilities', tabela.name, n).registros.push({
      aba:tabela.name, linha:n, tipo:'Demanda', idDemanda:texto(r,id), referencia:texto(r,codigo),
      titulo:texto(r,servico), status:texto(r,status), data:data(r,abertura), final:data(r,conclusao)
    });
  });

  const regulatorio = await planilha(pasta, arquivos, 'controle do regulatorio');
  for (const aba of regulatorio.worksheets) {
    if (!aba.actualRowCount) continue;
    const [rede, codigo, nome, documento, status, emissao, vencimento, responsavel, tipoDoc] = colunas(aba,
      ['Rede', 'Código', 'Nome', 'Documento', 'Status', 'Emissão', 'Vencimento','Responsável','Tipo Doc']);
    aba.eachRow((r,n) => {
      if (n === 1) return;
      const original = texto(r,rede);
      const unidade = texto(r,nome);
      if (!original && !unidade && !texto(r,codigo)) return;
      // As abas de contratos usam a marca. Em Pontuais cada linha identifica seu cliente.
      const grupo = aba.name === 'PONTUAIS' ? (original === 'PONTUAIS' ? unidade : original) : aba.name;
      adicionar(grupo, unidade, 'Regulatório', aba.name, n, texto(r,codigo), original).registros.push({
        aba:aba.name, linha:n, tipo:'Documento', titulo:texto(r,documento), status:texto(r,status),
        data:data(r,emissao), final:data(r,vencimento),
        painel:{responsavel:texto(r,responsavel),tipoDoc:texto(r,tipoDoc)}
      });
    });
  }

  const higiene = await planilha(pasta, arquivos, 'painel de higienizacao');
  const redes = higiene.getWorksheet('Clientes');
  const [campoCliente, campoCor] = colunas(redes, ['Cliente','Cor da etiqueta']);
  const coresClientes = new Map(), coresResponsaveis = new Map();
  redes.eachRow((r,n) => { if (n > 1 && texto(r,campoCliente)) {
    const grupo=cliente(texto(r,campoCliente)), cor=corValida(texto(r,campoCor));
    grupo.higiene={cor};
    coresClientes.set(chaveCliente(texto(r,campoCliente)),cor);
  } });
  const responsaveis = higiene.getWorksheet('Responsáveis');
  const [campoResponsavel,corResponsavel] = colunas(responsaveis,['Responsável','Cor']);
  responsaveis.eachRow((r,n)=>{if(n>1)coresResponsaveis.set(chaveOriginal(texto(r,campoResponsavel)),corValida(texto(r,corResponsavel)));});
  for (const nome of ['Faltas', 'Substituições']) {
    const aba = higiene.getWorksheet(nome);
    const [loja, rede, excluido] = colunas(aba, ['Loja', 'Rede', 'Excluído em']);
    const substituicao = nome === 'Substituições';
    const [status, ocorrencia, id, responsavel, statusFalta] = colunas(aba, [substituicao ? 'Status da substituição' : 'Status da Falta', 'Data da ocorrência','ID','Responsável','Status da Falta']);
    const [confirmacao] = substituicao ? [] : colunas(aba,['Atendimento confirmado para']);
    const [abertura, realizacao] = substituicao
      ? colunas(aba, ['Data de abertura da vaga', 'Data da substituição realizada']) : [];
    aba.eachRow((r,n) => {
      if (n === 1 || texto(r,excluido)) return;
      const unidade = texto(r,loja);
      if (!unidade && !texto(r,rede)) return;
      const numero = /^(\d+)\s*-/.exec(unidade)?.[1] || '';
      const redeNome=texto(r,rede), dia=data(r,ocorrencia), operador=texto(r,responsavel);
      const inicio=substituicao ? data(r,abertura)||dia : dia;
      const final=substituicao ? data(r,realizacao) : '';
      adicionar(texto(r,rede), unidade, 'Higienização', nome, n, numero).registros.push({
        aba:nome, linha:n, tipo:substituicao ? 'Substituição' : 'Falta',
        titulo:substituicao ? 'Substituição' : 'Falta', status:texto(r,status),
        data:inicio, final,
        painel:{demanda:identificador([chaveCliente(redeNome),texto(r,id)||nome+':'+n]),responsavel:operador,
          corCliente:coresClientes.get(chaveCliente(redeNome))||null, corResponsavel:coresResponsaveis.get(chaveOriginal(operador))||null,
          dataOcorrencia:dia,statusFalta:texto(r,statusFalta),
          atendimento:substituicao?'':confirmacaoHigiene(texto(r,confirmacao),dia,redeNome,unidade)}
      });
    });
  }

  const estoque = await planilha(pasta, arquivos, 'controle de estoque e patrimonio');
  for (const aba of estoque.worksheets.filter(a => a.name.includes('·'))) {
    const cabecalho = aba.getRows(1, 12).find(r => r.values.includes('Cód. Patrimônio'));
    if (!cabecalho) throw Error('Confira o cabeçalho de ' + aba.name + '.');
    const [local, patrimonio] = colunas(aba, ['Localização', 'Cód. Patrimônio'], cabecalho.number);
    aba.eachRow((r,n) => {
      const nome = texto(r,local);
      if (n <= cabecalho.number || r.getCell(local).isMerged || !texto(r,patrimonio) || !nome || normalizar(nome) === 'nan') return;
      adicionar('Grupo Pavão & Oliveira', nome, 'Estoque', aba.name, n);
    });
  }

  const pirelli = path.join(pasta, '..', 'Pirelli - Banheiros', 'index.html');
  const html = await readFile(pirelli, 'utf8').catch(e => {
    if (e.code !== 'ENOENT') throw e;
    return '';
  });
  if (/Gestão Facilities Pirelli/i.test(html) && /Unidade<br>\s*Campinas/i.test(html)) {
    adicionar('Pirelli', 'Campinas', 'Limpeza', 'Pirelli - Banheiros', null);
  }

  return Array.from(clientes.values(), grupo => {
    const unidades = [...grupo.unidades.values()];
    if (!grupo.interno) sugerir(unidades);
    return {...grupo, unidades};
  });
}

export async function prepararCadastro(db, pasta) {
  const lote = await lerCadastro(pasta);
  const sql = await readFile(new URL('../database/cadastro.sql', import.meta.url), 'utf8');
  await db.transaction(async tx => {
    await tx.exec(sql);
    await tx.query('SELECT cadastro.importar($1::jsonb)', [JSON.stringify(lote)]);
  });
}
