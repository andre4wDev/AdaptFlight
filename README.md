# AdaptFlight React website

## Project links

- Website: https://andre4wdev.github.io/AdaptFlight/
- About Us: https://andre4wdev.github.io/AdaptFlight/#/about
- Repository: https://github.com/andre4wDev/AdaptFlight
- Deployment status: https://github.com/andre4wDev/AdaptFlight/actions


This React + Vite project covers the AdaptFlight website.


## [Crop spraying simulator](https://andre4wdev.github.io/AdaptFlight/#/prototype)

Choose **Fly the prototype** on Products. Start the 120 m pass, steer with A and D or the arrow keys, and aim for the dashed line. Try a gust (G), then switch AdaptFlight on (T). W and S adjust speed, F toggles spray, C changes the camera, and P pauses or resumes. The same controls are available on screen.

The tank empties as the drone sprays, changing its response to steering and wind. Coverage is the treated fraction of the 5 m target lane already passed. The spray map shows the deposited strip in blue. The report compares two parallel flights with identical inputs and conditions, one always manual and one always assisted. Your own flight can switch modes at any time.

This is a browser simulation. The controller estimates disturbances and corrects lateral drift. Flight dynamics, spray and scores are illustrative. There is no trained AI model or connection to a real drone.

## Development

With Node.js 24, run `npm ci`, `npm test`, `npm run build` and `npm run dev`. The simulator uses a separate hash route, loads Three.js on demand and falls back to a 2D field view when WebGL is unavailable. Pushing to main runs the tests and builds the site for GitHub Pages.
