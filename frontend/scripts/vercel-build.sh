#!/bin/sh
# Vercel build (vercel.json -> buildCommand): the Expo web version with production settings.
# Each value can be overridden in Vercel -> Project Settings -> Environment Variables.
set -e
export APP_ENV="${APP_ENV:-production}"
export API_URL="${API_URL:-https://apna-mart-api.onrender.com/api/v1}"
export ENABLE_DEV_MOCKS=false # never the built-in test data on a deployed site
export ENABLE_DEV_TOOLS=false
export MAP_STYLE_URL="${MAP_STYLE_URL:-https://tiles.openfreemap.org/styles/liberty}"
export GEOCODER_PROVIDER="${GEOCODER_PROVIDER:-photon}"
export GEOCODER_URL="${GEOCODER_URL:-https://photon.komoot.io}"
echo "Building the website against $API_URL"
npx expo export --platform web --output-dir dist
