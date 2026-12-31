// Everything under /api is answered by the game-hub Worker, which has the accounts, the scores and the live boards.
export const onRequest = ({ request, env }) => env.HUB.fetch(request);
