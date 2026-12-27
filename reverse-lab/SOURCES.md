# Where the ideas come from

Read on Sun 27 Dec 2026. Every link was opened; "abstract" means no more could be read. Our remarks stand in [brackets].

## Two ways of time in one world

- Schulman (1999), [Opposite thermodynamic arrows of time](https://arxiv.org/abs/cond-mat/9911101): two weakly coupled toy gases keep opposite arrows if one starts and the other ends in order. Stronger coupling spoils both.
- Schrödinger (1931), [On the reversal of the laws of nature](https://arxiv.org/abs/2105.12617): a diffusion known at two moments favours neither direction of time.

## Wild water

- Gallavotti (1996), [Equivalence of dynamical ensembles and Navier Stokes equations](https://arxiv.org/abs/chao-dyn/9604006): a viscosity chosen at each moment to hold the enstrophy changes sign with the flow, so the equation runs both ways. He conjectures ordinary water's averages; Rondoni and Segre's runs (1999), [Fluctuations in 2D reversibly-damped turbulence](https://arxiv.org/abs/chao-dyn/9810028), fit that. Shukla et al. (2019), [Phase transition in time-reversible Navier-Stokes equations](https://arxiv.org/abs/1811.11503), hold the energy: under a weak push the small scales fill with noise. Margazoglou et al. (2022), [Non-equilibrium ensembles…](https://arxiv.org/abs/2201.00530): in strong turbulence that viscosity is hardly ever negative. [On a loop with our law it is, half the time.]
- Duponcheel et al. (2008), [Time-reversibility of the Euler equations…](https://research.dial.uclouvain.be/handle/2078.5/211551) (abstract): a frictionless solver that keeps the energy returns from "turbulence" almost perfectly to its simple start.
- Viswanath (2007), [Recurrent motions within plane Couette turbulence](https://arxiv.org/abs/physics/0604062): Newton's steps, each no longer than can be trusted, find turbulent flows that repeat.
- Pyragas (1992), [Continuous control of chaos…](https://web.archive.org/web/20230625210017/http://pyragas.pfi.lt/pdffiles/1992/pla92.pdf): a pull towards the state of one period ago steadies a repeating motion, and vanishes on it. Shaabani-Ardali et al. (2017), [Time-delayed feedback technique…](https://journals.aps.org/prfluids/abstract/10.1103/PhysRevFluids.2.113904) (abstract), so held a jet pushed in a rhythm. Lucas and Yasuda (2022), [Stabilisation of exact coherent structures…](https://arxiv.org/abs/2008.08388), warn: it fails if an odd number of disturbances grow without swinging, unless a symmetry is built in.

## The whole loop at once

- Kawahara and Kida (2001), [Periodic motion embedded in plane Couette turbulence…](https://www.cambridge.org/core/journals/journal-of-fluid-mechanics/article/abs/periodic-motion-embedded-in-plane-couette-turbulence-regeneration-cycle-and-burst/95E490C5D443C338D8AC1EF59129D91F) (abstract): turbulence stays mostly near one unstable flow that repeats, and shares its averages. [So a loop can look turbulent.] Chandler and Kerswell (2013), [Simple invariant solutions…](https://arxiv.org/abs/1207.4682), found 50 in two dimensions.
- Lan and Cvitanović (2004), [Variational method for finding periodic orbits…](https://arxiv.org/abs/nlin/0308008), bend a closed loop until it obeys the equation. Azimi et al. (2022), [Adjoint-based variational method…](https://arxiv.org/abs/2007.06427), fit this to large systems: errors do not grow as in marching. Farazmand (2016), [An adjoint-based approach…](https://arxiv.org/abs/1508.06363), did it for steady flows; Parker and Schneider (2022), [Variational methods for finding periodic orbits…](https://arxiv.org/abs/2108.12219), for loops in two dimensions, from poor guesses, in three days.
- Laurie and Bouchet (2015), [Computation of rare transitions…](https://arxiv.org/abs/1409.3219): the path with the least squared extra force is the likeliest under small random pushes.
- Arnold (1966), [Sur la géométrie différentielle des groupes de Lie…](https://www.numdam.org/item/AIF_1966__16_1_319_0/): perfect fluids flow along geodesics of volume-preserving maps. Brenier (1989), [The least action principle…](https://geodesic.mathdoc.fr/articles/10.1090/S0894-0347-1989-0969419-8/) (abstract), finds one between any two ends on a torus, if particles may take many paths at once. Thalabard and Bec (2020), [Turbulence of generalised flows…](https://arxiv.org/abs/1812.02167), warn: beyond about half a turn of a whirl it is unphysical. [Today's whirls make nine in a period.]
- Arnaudon et al. (2020), [An entropic interpolation problem…](https://arxiv.org/abs/1704.02126), add viscosity: in smooth solutions one velocity is damped forwards in time, one backwards, and their mean carries the fluid. [Our wind has that shape.]
- Lamb and Roberts (1998), [Time-reversal symmetry in dynamical systems: a survey](https://www.ma.imperial.ac.uk/~jswlamb/papers/survey.ps): a loop that is its own mirror image meets self-mirrored states exactly twice, and never attracts. [Frictionless marching cannot settle on one.]

## Whirls

- Laurent-Polz et al. (2011), [Point vortices on the sphere…](https://arxiv.org/abs/math/0402430): for point whirls on a ball, reflections turn time round.
- Treuille et al. (2003), [Keyframe control of smoke simulations](https://grail.cs.washington.edu/projects/smokeControl/), solve for winds and whirls that bring smoke to given pictures; McNamara et al. (2004), [Fluid control using the adjoint method](https://grail.cs.washington.edu/projects/control/fluidAdjoint.pdf), with millions of unknowns.

## Honey

- Keim et al. (2019), [Memory formation in matter](https://arxiv.org/abs/1810.08587), describe G. I. Taylor's film: a spot of dye in a slow fluid, smeared by turning a wall, comes back when the wall turns back.
- Aref et al. (2017), [Frontiers of chaotic advection](https://arxiv.org/abs/1403.2953): slow flows that change with time still fold ink into ever finer threads.

## Traced ink

- Neyret (2003), [Advected textures](https://evasion.inrialpes.fr/Publications/2003/Ney03/): fading between carried pictures leaves ghosts where a feature stands at different places in them. [Today's film does.]
- Qu et al. (2019), [Efficient and conservative fluids using bidirectional mapping](https://par.nsf.gov/servlets/purl/10108354): every resampling blurs further; so keep each place's way back instead. Tessendorf and Pelfrey (2011), [The characteristic map…](https://jtessen.people.clemson.edu/reports/papers_files/CMFluids.pdf), and Deng et al. (2023), [Fluid simulation on neural flow maps](https://arxiv.org/abs/2312.14635), do too; Taylor and Nave (2023), [A projection-based characteristic mapping method…](https://arxiv.org/abs/2106.13170), on the ball.

## What the eye notices

- Kawabe et al. (2015), [Seeing liquids from visual motion](https://pubmed.ncbi.nlm.nih.gov/25102388/) (abstract): people see a liquid by motion alone, if it changes smoothly from place to place. [A reversed flow is as smooth.]
- Levulis et al. (2025), [Subthreshold jitter in VR…](https://arxiv.org/abs/2504.16295): shaking is seen best at 12 a second; an older study, cited there, says 5 to 20. [Our film shakes at 6.]
- Hanyu et al. (2023), [Ready to detect a reversal of time's arrow](https://pmc.ncbi.nlm.nih.gov/articles/PMC10113813/): people miss 39 % of reversed clips, but matter that should spread gives them away.
- Oborn et al. (2018), [Time-reversed art directable smoke simulation](https://diglib7.eg.org/bitstream/handle/10.2312/egs20181030/001-004.pdf): smoke solved backwards "feels unnatural" when disorder grows into order.
