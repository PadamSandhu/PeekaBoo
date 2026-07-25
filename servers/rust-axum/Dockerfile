FROM rust:1.83-alpine AS build
RUN apk add --no-cache musl-dev build-base
WORKDIR /app
COPY Cargo.toml Cargo.lock* ./
COPY src ./src
RUN cargo build --release

FROM alpine:3.20
COPY --from=build /app/target/release/rust-axum /server
EXPOSE 3000
CMD ["/server"]
