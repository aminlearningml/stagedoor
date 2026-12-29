# The Bruno Collection

Requests to try the backend without a screen ([ADR-010](../docs/adr/010-tests-and-requests.md)). Open this folder in the [Bruno app](https://www.usebruno.com/downloads) with **Open Collection**. The Overview there says how to run it.

`./check.sh` runs the same files, all folders at the same time.

| Part | What it does |
| :--- | :--- |
| **A numbered folder** | One feature, from top to bottom. It starts with its own guest, and needs nothing from another folder |
| **`opencollection.yml`** | What all requests share: the addresses, the app key, the session of the guest, and the text of the Overview |
| **`scripts/send-id.js`** | Sends the ID of a query and not its text, because the backend accepts only queries that it knows |
| **`scripts/wait-until.js`** | Asks again every second, for an answer that comes later, such as an email |
| **`bruno-queries`** in `compose.yaml` | Gives the backend the list of the queries in this folder, when it starts |
| **`time-skipper`** in `compose.yaml` | Lets a request skip a wait of minutes. Only your own computer and the checks have it |

## Add a Request

1. **Copy a file that looks like it,** and change `name` and `seq`, which is its place in the folder. Start the file name with the same number. Or make it in the app.
2. **Give it a name that says what happens:** "Hold two tickets", or "Refuse 11 tickets" when the backend must say no.
3. **Add at least one test.** Its name is a sentence about behaviour.
4. **A new feature gets a new folder.** Copy the first requests, so that it can run by itself. Don't use a value that another folder saved.
5. **Tell the backend about a new query.** Under `./dev.sh` it learns it by itself. Else run `docker compose up --detach --force-recreate bruno-queries backend`. Write the query on more than one line.

**Which requests?** The complete flow of the feature and its main errors. All other cases belong in the code and API tests, which are faster.

**No real names or keys.** These files are public.
