# AdaptFlight React website

## Project links

- Website: https://andre4wdev.github.io/AdaptFlight/
- About Us: https://andre4wdev.github.io/AdaptFlight/#/about
- Repository: https://github.com/andre4wDev/AdaptFlight
- Deployment status: https://github.com/andre4wDev/AdaptFlight/actions


This React + Vite project covers the AdaptFlight website.


## [HIGH-FIDELITY PROTOTYPE](https://andre4wdev.github.io/AdaptFlight/#/prototype)

Choose **Fly the prototype** on Products. Steer with A and D or the arrow keys, and aim for the dashed line. C changes the camera and P pauses or resumes. The same controls are available on screen.

1. **Fly manually for 120 m.** Try a gust (G), adjust speed (W and S) or toggle spray (F). The cyan ghost shows how the controller would respond to your steering. Only your solid drone sprays and records a score.
2. **Choose Fly with AdaptFlight.** Steer a second time with assistance. The orange ghost replays your recorded manual path. Your original speed, spray timing, wind and gusts repeat at each time step. Both ghosts appear slightly ahead for visibility. Their lateral positions show the same instant as the solid drone.
3. **Compare your flights.** The report uses the paths and scores from your two completed passes. Retrying the assisted flight preserves your manual recording. Starting a new manual flight, leaving the simulator or refreshing the page clears it. Recordings stay in browser memory for the current session.

The tank empties as the drone sprays, changing its response to steering and wind. Coverage is the treated fraction of the 5 m target lane already passed. The spray map shows the deposited strip in blue. Average drift is the distance-weighted mean absolute offset from the centerline. Off-target spray is the area sprayed outside the lane.

This is a browser simulation. There is no trained AI model or connection to a real drone.

