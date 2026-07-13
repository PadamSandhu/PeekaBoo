FROM golang:1.23-alpine AS build
WORKDIR /app
COPY go.mod go.sum ./
RUN go mod download
COPY main.go ./
RUN CGO_ENABLED=0 go build -ldflags="-s -w" -o server .

FROM alpine:3.20
COPY --from=build /app/server /server
EXPOSE 3000
CMD ["/server"]
