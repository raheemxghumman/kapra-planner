# Postman collection

[`kapra-planner.postman_collection.json`](kapra-planner.postman_collection.json) has every route of the API (102 requests), one folder per module, each with an example body.

## Use it

1. In Postman, choose **Import** and pick the file.
2. Start the API (`npm run dev:api`). If it runs somewhere else, change the `baseUrl` variable of the collection (default `http://localhost:3000/api/v1`).
3. Send **auth / Register** or **auth / Login** with your own local account. A small script saves the returned token in the `accessToken` variable, and every protected request uses it.
4. Replace `<id>` or `<slug>` in the path variables with real values from earlier responses.

Customer, tailor, brand and admin routes need a token of that role. With the wrong role the API answers 403.

No real password, token or key is saved in the file. The example password `ChangeMe123` is only a placeholder.

## Update it after changing routes

With the API running:

```bash
npm run postman:export -w api
```

The script reads the Swagger document at `/api/docs-json` and writes this file again. To read from another address: `node api/scripts/export-postman.mjs <url> <output file>`.
