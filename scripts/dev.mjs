import concurrently from "concurrently";

const apiURL = process.env.NEXT_PUBLIC_API_URL || `http://127.0.0.1:${process.env.PORT || 8080}`;
const { result } = concurrently([
  { name: "api", command: "go -C backend run ." },
  {
    name: "web",
    command: "pnpm --filter frontend dev --port 3000",
    env: { NEXT_PUBLIC_API_URL: apiURL },
  },
], { killOthersOn: ["success", "failure"] });

try {
  await result;
} catch {
  process.exitCode = 1;
}
