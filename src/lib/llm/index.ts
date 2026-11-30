import "server-only";

// App entry point. Scripts (accuracy check) import ./core directly, which has no server-only guard.
export * from "./core";
