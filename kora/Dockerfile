FROM ghcr.io/solana-foundation/kora:latest

WORKDIR /app
COPY kora.toml /app/kora.toml

EXPOSE 8080
CMD ["kora", "rpc", "--config", "/app/kora.toml"]
