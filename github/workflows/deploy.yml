name: Plan Reconciliation CI/CD

# NOT DEPLOYING YET: waiting for collaborator access to the monday app.
# The pipeline only runs when started by hand (Actions tab > Run workflow), so pushes deploy nothing.
# To switch on automatic deploys, add these under "on:" (as in the other apps):
#   push:
#     branches: [main]
#   pull_request:
#     branches: [main]
on:
  workflow_dispatch:

permissions:
  contents: read

concurrency:
  group: plan-reconciliation-production
  cancel-in-progress: false

jobs:
  pipeline:
    uses: Holden-Installations/shared-workflows/.github/workflows/monday-deploy.yml@main
    with:
      app_id: 'REPLACE_WITH_APP_ID'          # the Plan Reconciliation app id from the monday developer centre
      app_name: 'Plan Reconciliation'
      multi_folder: true
    secrets:
      MONDAY_API_TOKEN: ${{ secrets.MONDAY_API_TOKEN }}
