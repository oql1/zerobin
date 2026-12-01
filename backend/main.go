package main

import (
	"context"
	"log"
	"net"
	"net/http"
	"os"
	"strings"
	"time"

	"zerobin/internal/repository"
	"zerobin/internal/service"
	"zerobin/internal/transport"
)

func main() {
	var data service.Repository
	databaseURL := os.Getenv("DATABASE_URL")
	host := os.Getenv("ZEROBIN_BIND_HOST")
	if os.Getenv("VERCEL") != "" {
		host = ""
	} else if host == "" {
		host = "127.0.0.1"
	}
	switch {
	case databaseURL != "":
		ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
		postgres, err := repository.NewPostgres(ctx, databaseURL)
		cancel()
		if err != nil {
			log.Fatal("PostgreSQL connection failed")
		}
		defer postgres.Close()
		data = postgres
	case os.Getenv("VERCEL") != "":
		log.Fatal("DATABASE_URL is required")
	default:
		dir := os.Getenv("ZEROBIN_DATA_DIR")
		if dir == "" {
			dir = ".data"
		}
		local, err := repository.NewLocal(dir)
		if err != nil {
			log.Fatal(err)
		}
		data = local
	}
	pastes := service.NewPastes(data)
	storageURL, storageKey := os.Getenv("SUPABASE_URL"), os.Getenv("SUPABASE_SECRET_KEY")
	if storageURL != "" || storageKey != "" {
		postgres, ok := data.(*repository.Postgres)
		if !ok || storageURL == "" || storageKey == "" {
			log.Fatal("attachments require DATABASE_URL, SUPABASE_URL and SUPABASE_SECRET_KEY")
		}
		storage, err := repository.NewSupabaseStorage(storageURL, storageKey, "zerobin-attachments")
		if err != nil {
			log.Fatal(err)
		}
		pastes.EnableAttachments(service.NewAttachments(postgres, storage))
	}
	if _, local := data.(repository.Local); local {
		go func() {
			ticker := time.NewTicker(time.Minute)
			defer ticker.Stop()
			for {
				if err := pastes.Cleanup(context.Background()); err != nil {
					log.Printf("local cleanup: %v", err)
				}
				<-ticker.C
			}
		}()
	}
	port := os.Getenv("PORT")
	if port == "" {
		port = "8080"
	}
	server := &http.Server{
		Addr:              net.JoinHostPort(host, port),
		Handler:           transport.NewHandler(pastes, os.Getenv("CRON_SECRET"), strings.TrimRight(os.Getenv("ZEROBIN_WEB_ORIGIN"), "/")),
		ReadHeaderTimeout: 5 * time.Second,
		ReadTimeout:       90 * time.Second,
		WriteTimeout:      3 * time.Minute,
		IdleTimeout:       time.Minute,
	}
	log.Printf("ZeroBin API listening on %s", server.Addr)
	log.Fatal(server.ListenAndServe())
}
