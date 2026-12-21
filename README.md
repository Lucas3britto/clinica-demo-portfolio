# Clínica Demo — portfólio de Lucas Britto

Demonstração de um sistema de gestão clínica, com backend Java/Spring Boot, frontend React/TypeScript e PostgreSQL. Edição pública separada do projeto principal privado, preparada para apresentar código, organização e decisões técnicas em processos seletivos.

> **Somente leitura e dados fictícios.** Não insira documentos, contatos ou informações de saúde reais. Não possui finalidade assistencial, integração real de pagamentos ou validação para uso em clínicas. Esta edição representa uma instalação de uma clínica; não implementa um SaaS multi-tenant completo.

## O que explorar

- Agenda por dia/sala, filtros por profissional e estados de agendamento.
- Cadastros demonstrativos de pacientes, profissionais e procedimentos.
- Organização das telas de atendimento, prontuário e financeiro.
- API com autenticação por sessão, CSRF e permissões por perfil.
- Migrações Flyway e restrições de integridade no PostgreSQL.

Cadastros, alterações, uploads e convites públicos estão bloqueados **no servidor**. As telas de formulário podem ser abertas para explorar a interface; tentar salvar retorna uma mensagem de demonstração somente leitura. Prontuário e financeiro começam sem registros clínicos/financeiros. O agendamento de exemplo pertence ao dia da primeira inicialização do banco: use o seletor de data ao voltar em outro dia.

## Stack e organização

| Camada | Tecnologias |
| --- | --- |
| Backend | Java 21, Spring Boot, Spring Security, JDBC |
| Frontend | React, TypeScript, Vite |
| Persistência | PostgreSQL 17, Flyway, extensão btree_gist |
| Verificações | JUnit, Spring Test, Mockito, TypeScript e build Vite |
| Ambiente local | Docker Compose, banco e volume exclusivos |

```mermaid
flowchart LR
    B[Navegador local] -->|HTTP + sessão / CSRF| A[Spring Boot + frontend estático]
    A --> R[Filtro de somente leitura]
    R --> C[Controllers e serviços]
    C --> J[JDBC]
    J --> P[(PostgreSQL de demonstração)]
    F[Flyway + dados fictícios] --> P
```

O frontend usa rotas relativas `/api`. O build Docker empacota os arquivos estáticos no Spring Boot, mantendo a mesma origem para interface e sessão. O projeto utiliza JDBC e migrações SQL; não deve ser apresentado como implementação com JPA.

## Executar localmente com Docker

Pré-requisito: Docker com Compose.

1. Copie `.env.example` para `.env` e substitua as duas senhas de exemplo por valores locais diferentes. A senha do administrador deve ter pelo menos 12 caracteres e até 72 bytes. Não reutilize senhas de outras contas.
2. Execute na raiz:

   ```sh
   docker compose up --build -d --wait
   ```

3. Abra **http://127.0.0.1:18080** e entre com usuário `portfolio` e a senha administrativa definida no `.env`.
4. Para parar a demonstração, execute `docker compose down`. Isso preserva os dados fictícios no volume exclusivo.

O banco usa `clinica_portfolio`, a porta local `15432` e o volume `portfolio-only-db`. Não conecte a demonstração ao banco do produto principal. As portas publicadas ficam em loopback; esta configuração é destinada a uso local. As contas antigas `admin/admin` e `esteticista/esteticista` estão desabilitadas nesta edição.

## Compilar e testar sem Docker

Pré-requisitos: JDK 21 ou superior, Maven, Node.js 22.12 ou superior.

```sh
cd backend
mvn verify
cd ../frontend
npm ci --ignore-scripts
npm run build
npm audit
```

Esses comandos validam compilação e testes de unidade sem banco. Para execução separada, provisione **um banco novo e exclusivo**, configure `DB_URL`, `DB_USER`, `DB_PASSWORD`, `STAFF_BOOTSTRAP_USER` e `STAFF_BOOTSTRAP_PASSWORD`, e use `mvn spring-boot:run` em `backend/` e `npm run dev` em `frontend/`. O perfil padrão é `portfolio`; a conexão padrão espera o banco demonstrativo em `127.0.0.1:15432/clinica_portfolio`. O Vite usa loopback e encaminha `/api` para `127.0.0.1:8080`.

## Escopo de segurança e revisão

- Snapshot com histórico novo, sem os commits, arquivos de IDE, builds, dependências instaladas ou scripts da máquina original.
- Nome da clínica substituído por identidade fictícia.
- Imagens originais excluídas; diagramas SVG neutros próprios usados como exemplos visuais, sem valor diagnóstico.
- Filtro de somente leitura cobre mudanças via API, uploads e convites, além das telas.
- `.env` e dados locais não são versionados. O arquivo `.env.example` contém somente placeholders públicos.
- Senha de alteração usa a mesma validação da criação de contas.

Consulte [a revisão e seus limites](docs/REVISAO.md). Publicar o código não equivale a disponibilizar uma instalação para pacientes reais. Hospedagem aberta requer outra revisão, HTTPS, proteção de login, limites de uso e isolamento apropriado.

## Sobre o projeto

Projeto pessoal de Lucas Britto em evolução, usado para estudo e demonstração técnica. Em entrevista, vale explorar o fluxo frontend → API → banco, as restrições da agenda, a política de acesso e as diferenças entre a edição demonstrativa e o produto privado. A existência do código não substitui a capacidade de explicar e manter cada parte.

## Direitos e dependências

Código autoral disponibilizado para visualização e avaliação de portfólio. Não foi concedida licença geral de reutilização comercial. Bibliotecas externas mantêm suas próprias licenças e são obtidas pelos gerenciadores de dependências; não estão copiadas neste repositório.
