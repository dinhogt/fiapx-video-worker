# fiapx-video-worker

Consumer SQS do FIAP X Video Processor: ffprobe/ffmpeg em janelas de 60 s, zip em streaming, SNS de status, idempotência por zip no S3.

## Runtime

- Node 22, porta `3000` (`/health/*`, `/metrics`)
- Imagem Debian bookworm + `ffmpeg`/`ffprobe`, uid `10001`, `WORK_ROOT=/work` (emptyDir no k8s)
- CI instala ffmpeg antes dos testes (E-06)

## Local

```bash
cp .env.example .env
yarn install
yarn lint && yarn test:cov && yarn build
```

## Imagem

```bash
echo "${NPM_TOKEN:-}" > /tmp/npm_token
docker buildx build --secret id=npm_token,src=/tmp/npm_token -t video-worker:local --load .
```
