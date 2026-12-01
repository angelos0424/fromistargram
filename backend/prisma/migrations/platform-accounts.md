# Instagram·X 계정 분리 배포

기존 DB에는 **새 백엔드를 시작하기 전에** 이번 릴리스의 `backend/`에서 아래 SQL 두 개를 순서대로 적용합니다. Coolify에서 `main` 병합 시 자동으로 배포한다면 PR의 SQL을 먼저 적용하거나, 자동 배포를 일시 중지하고 SQL을 적용한 뒤 배포합니다. Coolify의 Pre-deployment Command는 현재 실행 중인 컨테이너에서 실행되므로 새 SQL 파일을 미리 제공해야 합니다. [Coolify 배포 명령 문서](https://coolify.io/docs/applications/builds/dockerfile#deployment-commands)

```sh
pnpm exec prisma db execute --schema prisma/schema.prisma --file prisma/migrations/add_post_platform.sql && pnpm exec prisma db execute --schema prisma/schema.prisma --file prisma/migrations/separate_platform_accounts.sql
```

### Coolify에서 현재 API 컨테이너로 적용

병합 전 `Terminal → api`에는 계정 분리 SQL이 아직 없습니다. 운영 DB 백업이 완료되면 같은 터미널에서 아래 블록을 실행합니다. PR #114에서 검증한 커밋의 SQL 두 개를 임시 폴더에 모두 받은 뒤, 컨테이너에 설치된 Prisma로 순서대로 적용합니다.

```sh
(
  set -e
  cd /workspace/backend
  dir=$(mktemp -d)
  trap 'rm -rf "$dir"' EXIT
  base=https://raw.githubusercontent.com/angelos0424/fromistargram/245268cf1c540205c77aba3073606d3bf6def9e8/backend/prisma/migrations
  for sql in add_post_platform.sql separate_platform_accounts.sql; do
    wget -O "$dir/$sql" "$base/$sql"
  done
  for sql in add_post_platform.sql separate_platform_accounts.sql; do
    ./node_modules/.bin/prisma db execute --schema prisma/schema.prisma --file "$dir/$sql"
  done
  echo 'DB 마이그레이션 완료'
)
```

두 SQL 모두 재실행할 수 있습니다. Instagram 게시물만 있으면 추가 입력은 필요 없습니다. 기존 Instagram 계정 ID, 게시물 링크, 프로필, 하이라이트와 원본 파일 경로가 유지됩니다. `prisma db push`로 새 DB를 만든 경우에도 두 번째 SQL이 계정 ID와 플랫폼의 일치를 검사하는 제약을 추가합니다. 배포 후 `/api/accounts`와 `/api/posts`가 200으로 응답하고 각 계정과 게시물에 `platform`이 포함되는지 확인합니다.

이전 버전에서 이미 X 게시물을 저장했다면 원래 `accountId`는 파일이 있는 폴더만 알려 줍니다. 먼저 `add_post_platform.sql`을 적용한 뒤 아래 쿼리로 확인할 게시물을 조회합니다.

```sql
SELECT id, "accountId", caption FROM "Post" WHERE platform = 'x' ORDER BY id;
```

각 게시물을 작성한 실제 X 핸들을 확인하고, 아래 예시처럼 **하나의 psql 세션**에서 임시 표를 채운 뒤 계정 분리 SQL을 실행합니다. 한 Instagram 폴더에 여러 X 계정의 게시물이 있어도 게시물별로 지정할 수 있습니다. 매핑이 누락되면 계정 분리 트랜잭션 전체가 롤백됩니다.

```sql
\set ON_ERROR_STOP on
CREATE TEMP TABLE "LegacyXPostAccount" ("postId" text PRIMARY KEY, "xHandle" text NOT NULL);
-- 예시 값을 실제 게시물 ID와 확인된 X 핸들로 교체합니다.
INSERT INTO "LegacyXPostAccount" VALUES ('example-post-id', 'verified_x_handle');
\i prisma/migrations/separate_platform_accounts.sql
```

## 계정과 원본 파일 식별자

각 플랫폼의 계정 ID는 독립적입니다. Instagram은 기존 핸들, X는 실제 X 핸들을 소문자로 바꾼 `x:<핸들>`을 사용합니다. 계정 목록에서 각 플랫폼의 프로필과 게시물 수를 따로 확인할 수 있습니다.

`accountId`는 작성 계정입니다. 예를 들어 `studio`와 `x:studio`는 서로 다른 계정입니다. 앞으로 X 게시물을 저장할 때는 실제 X 핸들로 X 계정을 만들고 게시물에 그 계정 ID와 `platform=x`를 지정합니다. `mediaAccountId`는 원본 파일의 폴더입니다. 이전 X 게시물을 옮긴 경우에는 작성 계정 ID와 다를 수 있습니다.
