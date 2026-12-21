# Revisão da edição pública

## Preparação do snapshot

O histórico do projeto privado foi examinado em 21 commits alcançáveis, com 696 blobs; 628 eram textuais. A busca por padrões de tokens de provedores e chaves privadas não encontrou ocorrências nesses textos. Isso é uma verificação por padrões e revisão manual, não garantia de ausência de segredos.

Foram identificados caminhos locais em arquivos de IDE e artefatos de compilação, além de identidade de uma clínica no formulário. Esses itens não fazem parte desta edição. Oito imagens sem comprovação de origem/licença foram excluídas e substituídas por SVGs neutros. Binários históricos não foram auditados internamente nem copiados.

A publicação utiliza um repositório independente, com novo histórico e somente arquivos revisados. Não é um fork que preserve o histórico privado.

## Comportamento demonstrativo

`PortfolioReadOnlyFilter` bloqueia mutações de API, anexos e convites, incluindo leitura do formulário público. Mantém leitura e login/logout. Contas de demonstração antigas estão desativadas. Senhas e conexão de banco vêm do ambiente local; os placeholders de `.env.example` são públicos e devem ser substituídos.

O Compose restringe as portas publicadas a loopback e usa base e volume exclusivos. Os seeds criam somente exemplos fictícios, sem documentos, assinaturas, fotos ou históricos de saúde reais. Não há integração real com meios de pagamento.

## Limites

Esta edição não foi certificada para uso clínico, conformidade legal ou operação multi-tenant. Uma instância compartilhada na internet necessita de revisão específica, proteção contra tentativas de login, HTTPS, cookies seguros, limites de uso e plano de isolamento. Não hospede usando banco, domínio, credenciais ou dados do produto privado.

Os diagramas são placeholders visuais: não representam classificações clínicas. Os formulários permanecem no código para demonstrar organização e fluxos; a gravação é bloqueada no servidor.

## Verificações

- Compilação backend e cinco testes de unidade: executados com sucesso.
- Build TypeScript/Vite: executado com sucesso.
- Auditoria npm: a versão original do Vite apresentou alertas; atualizada para 7.3.8. Após atualização, nenhum alerta reportado pelo npm no momento da consulta.
- PostgreSQL 17 isolado: 22 migrações aplicadas, incluindo seed fictício.
- Servidor real Tomcat: 16 verificações HTTP aprovadas, incluindo assets, sessão, login com CSRF, consulta de pacientes/agenda, logout e bloqueio de alterações, uploads e convites. A quantidade de pacientes permaneceu inalterada após as tentativas bloqueadas.
- Interface de login aberta e inspecionada no navegador: banner e identidade demonstrativa visíveis.
- A imagem Docker e o comando Compose completo não foram executados nesta máquina, que não tem Docker disponível. O empacotamento equivalente de frontend estático no Spring foi validado em execução local.
- Não foi realizada análise exaustiva das dependências Java por ferramenta SCA.
- Verificação por padrões não analisa todos os formatos de segredo nem comprova segurança da aplicação.

Referência da correção Vite: https://github.com/advisories/GHSA-4w7w-66w2-5vf9 .
