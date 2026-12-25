//! Glow Garden: a small Bevy 0.20 scene built for the browser through WebGPU.
//!
//! Drag to orbit, scroll or pinch to zoom, click or tap the floor to drop a
//! glowing orb. The camera drifts around on its own after a few idle seconds.

use std::f32::consts::{PI, TAU};

use bevy::{
    camera::Hdr,
    diagnostic::{DiagnosticsStore, FrameTimeDiagnosticsPlugin},
    input::{
        mouse::{AccumulatedMouseMotion, AccumulatedMouseScroll, MouseScrollUnit},
        touch::Touches,
    },
    light::{CascadeShadowConfigBuilder, GlobalAmbientLight},
    pbr::{DistanceFog, FogFalloff},
    post_process::bloom::Bloom,
    prelude::*,
    render::view::Tonemapping,
    window::PrimaryWindow,
};

const FOG: Color = Color::srgb(0.02, 0.025, 0.06);
const MAX_ORBS: usize = 48;
const ORB_LIFE: f32 = 9.0;
const RING: usize = 12;

fn main() {
    App::new()
        .insert_resource(ClearColor(FOG))
        .insert_resource(GlobalAmbientLight {
            color: Color::srgb(0.5, 0.55, 1.0),
            brightness: 60.0,
            ..default()
        })
        .add_plugins((
            DefaultPlugins.set(WindowPlugin {
                primary_window: Some(Window {
                    title: "Glow Garden".into(),
                    canvas: Some("#bevy".into()),
                    fit_canvas_to_parent: true,
                    // Let the page keep its own keys (reload, devtools).
                    prevent_default_event_handling: false,
                    ..default()
                }),
                ..default()
            }),
            FrameTimeDiagnosticsPlugin::default(),
        ))
        .init_resource::<Orbit>()
        .init_resource::<Gesture>()
        .init_resource::<Rng>()
        .add_systems(Startup, setup)
        .add_systems(
            Update,
            (
                orbit_input,
                apply_orbit.after(orbit_input),
                spin,
                bob,
                wander_lights,
                drop_orbs.after(orbit_input),
                orb_physics,
                report_fps,
            ),
        )
        .run();
}

/// Camera orbit state, in spherical coordinates around a fixed focus.
#[derive(Resource)]
struct Orbit {
    yaw: f32,
    pitch: f32,
    dist: f32,
    idle: f32,
}

impl Default for Orbit {
    fn default() -> Self {
        // Start inside the colonnade, looking between two pillars.
        Self { yaw: 0.31, pitch: 0.34, dist: 15.0, idle: 0.0 }
    }
}

/// Tracks one press-to-release gesture so a click can be told from a drag.
#[derive(Resource, Default)]
struct Gesture {
    travelled: f32,
    pinch: Option<f32>,
}

/// A tiny xorshift generator; the scene needs colours, not cryptography.
#[derive(Resource)]
struct Rng(u32);

impl Default for Rng {
    fn default() -> Self {
        Self(0x9E37_79B9)
    }
}

impl Rng {
    fn next(&mut self) -> f32 {
        self.0 ^= self.0 << 13;
        self.0 ^= self.0 >> 17;
        self.0 ^= self.0 << 5;
        (self.0 >> 8) as f32 / (1u32 << 24) as f32
    }
}

#[derive(Component)]
struct Spin(Vec3);

#[derive(Component)]
struct Bob {
    base: f32,
    phase: f32,
}

#[derive(Component)]
struct Wander {
    radius: f32,
    speed: f32,
    phase: f32,
    height: f32,
}

#[derive(Component)]
struct Orb {
    vel: Vec3,
    age: f32,
    glow: LinearRgba,
}

#[derive(Resource)]
struct OrbAssets {
    mesh: Handle<Mesh>,
}

fn setup(
    mut commands: Commands,
    mut meshes: ResMut<Assets<Mesh>>,
    mut materials: ResMut<Assets<StandardMaterial>>,
) {
    // Camera: HDR so emissive surfaces exceed 1.0 and feed the bloom pass.
    commands.spawn((
        Camera3d::default(),
        Hdr,
        Tonemapping::TonyMcMapface,
        Bloom::NATURAL,
        DistanceFog {
            color: FOG,
            directional_light_color: Color::srgba(1.0, 0.75, 0.5, 0.35),
            directional_light_exponent: 24.0,
            falloff: FogFalloff::Exponential { density: 0.035 },
        },
        Transform::default(), // placed by apply_orbit
    ));

    // Low warm key light with cascaded shadows.
    commands.spawn((
        DirectionalLight {
            color: Color::srgb(1.0, 0.86, 0.7),
            illuminance: 6_000.0,
            shadow_maps_enabled: true,
            ..default()
        },
        CascadeShadowConfigBuilder {
            maximum_distance: 60.0,
            first_cascade_far_bound: 12.0,
            ..default()
        }
        .build(),
        Transform::from_xyz(-8.0, 10.0, 6.0).looking_at(Vec3::ZERO, Vec3::Y),
    ));

    // Floor: dark, slightly glossy, so the glow pools on it.
    commands.spawn((
        Mesh3d(meshes.add(Plane3d::default().mesh().size(80.0, 80.0))),
        MeshMaterial3d(materials.add(StandardMaterial {
            base_color: Color::srgb(0.05, 0.055, 0.08),
            perceptual_roughness: 0.28,
            reflectance: 0.6,
            ..default()
        })),
    ));

    // Centrepiece: a gold torus spinning around a hot core with its own light.
    commands.spawn((
        Mesh3d(meshes.add(Torus::new(2.1, 2.7))),
        MeshMaterial3d(materials.add(StandardMaterial {
            base_color: Color::srgb(1.0, 0.78, 0.34),
            metallic: 1.0,
            perceptual_roughness: 0.18,
            ..default()
        })),
        Transform::from_xyz(0.0, 3.2, 0.0),
        Spin(Vec3::new(0.35, 0.6, 0.0)),
    ));
    commands.spawn((
        Mesh3d(meshes.add(Sphere::new(0.9).mesh().ico(5).unwrap())),
        MeshMaterial3d(materials.add(StandardMaterial {
            base_color: Color::BLACK,
            emissive: LinearRgba::rgb(14.0, 6.0, 1.6),
            ..default()
        })),
        Transform::from_xyz(0.0, 3.2, 0.0),
        PointLight {
            color: Color::srgb(1.0, 0.6, 0.25),
            intensity: 400_000.0,
            range: 30.0,
            radius: 0.9,
            ..default()
        },
    ));

    // A ring of spheres sweeping roughness and metalness: a material swatch.
    let ball = meshes.add(Sphere::new(0.75).mesh().ico(4).unwrap());
    for i in 0..RING {
        let t = i as f32 / RING as f32;
        let angle = t * TAU;
        let pos = Vec3::new(angle.cos() * 7.5, 0.0, angle.sin() * 7.5);
        commands.spawn((
            Mesh3d(ball.clone()),
            MeshMaterial3d(materials.add(StandardMaterial {
                base_color: Color::hsl(t * 360.0, 0.65, 0.55),
                metallic: if i % 2 == 0 { 1.0 } else { 0.0 },
                perceptual_roughness: 0.08 + 0.8 * ((i / 2) as f32 / (RING / 2) as f32),
                ..default()
            })),
            Transform::from_translation(pos + Vec3::Y * 1.2),
            Bob { base: 1.2, phase: angle },
        ));
    }

    // Outer colonnade: dark pillars with emissive cyan bands.
    let pillar = meshes.add(Cuboid::new(0.9, 7.0, 0.9));
    let band = meshes.add(Cuboid::new(0.95, 0.18, 0.95));
    let stone = materials.add(StandardMaterial {
        base_color: Color::srgb(0.12, 0.13, 0.17),
        perceptual_roughness: 0.7,
        ..default()
    });
    let neon = materials.add(StandardMaterial {
        base_color: Color::BLACK,
        emissive: LinearRgba::rgb(0.4, 4.0, 6.0),
        ..default()
    });
    for i in 0..10 {
        let angle = i as f32 / 10.0 * TAU + PI / 10.0;
        let base = Vec3::new(angle.cos() * 18.0, 0.0, angle.sin() * 18.0);
        commands.spawn((
            Mesh3d(pillar.clone()),
            MeshMaterial3d(stone.clone()),
            Transform::from_translation(base + Vec3::Y * 3.5),
        ));
        for h in [1.2, 3.6, 6.0] {
            commands.spawn((
                Mesh3d(band.clone()),
                MeshMaterial3d(neon.clone()),
                Transform::from_translation(base + Vec3::Y * h),
            ));
        }
    }

    // Two coloured lights wandering the garden, each with a visible bulb.
    let bulb = meshes.add(Sphere::new(0.22).mesh().ico(3).unwrap());
    for (i, rgb) in [(1.0, 0.2, 0.75), (0.2, 0.7, 1.0)].into_iter().enumerate() {
        let color = Color::srgb(rgb.0, rgb.1, rgb.2);
        commands.spawn((
            Mesh3d(bulb.clone()),
            MeshMaterial3d(materials.add(StandardMaterial {
                base_color: Color::BLACK,
                emissive: color.to_linear() * 18.0,
                ..default()
            })),
            PointLight {
                color,
                intensity: 250_000.0,
                range: 22.0,
                radius: 0.22,
                ..default()
            },
            Transform::default(),
            Wander {
                radius: 10.5 + i as f32 * 1.5,
                speed: if i == 0 { 0.32 } else { -0.24 },
                phase: i as f32 * PI,
                height: 1.6 + i as f32 * 1.2,
            },
        ));
    }

    commands.insert_resource(OrbAssets {
        mesh: meshes.add(Sphere::new(0.32).mesh().ico(3).unwrap()),
    });

    info!("glow-garden: scene built");
}

fn orbit_input(
    mut orbit: ResMut<Orbit>,
    mut gesture: ResMut<Gesture>,
    buttons: Res<ButtonInput<MouseButton>>,
    motion: Res<AccumulatedMouseMotion>,
    scroll: Res<AccumulatedMouseScroll>,
    touches: Res<Touches>,
    time: Res<Time>,
) {
    let mut drag = Vec2::ZERO;
    let mut zoom = 1.0;

    if buttons.just_pressed(MouseButton::Left) {
        gesture.travelled = 0.0;
    }
    // A drag can end in the frame it moved in, so the release frame counts too.
    if buttons.pressed(MouseButton::Left) || buttons.just_released(MouseButton::Left) {
        drag += motion.delta;
    }

    if scroll.delta.y != 0.0 {
        let lines = match scroll.unit {
            MouseScrollUnit::Line => scroll.delta.y,
            MouseScrollUnit::Pixel => scroll.delta.y / 100.0,
        };
        zoom *= 0.9_f32.powf(lines);
    }

    let active: Vec<_> = touches.iter().collect();
    // A touch that started and ended this frame is no longer active, so `<= 1`.
    if touches.any_just_pressed() && active.len() <= 1 {
        gesture.travelled = 0.0;
    }
    match active.as_slice() {
        [one] => {
            drag += one.delta();
            gesture.pinch = None;
        }
        [a, b, ..] => {
            let span = a.position().distance(b.position());
            if let Some(prev) = gesture.pinch
                && span > 1.0
            {
                zoom *= prev / span;
            }
            gesture.pinch = Some(span);
            // A pinch is never a tap.
            gesture.travelled = f32::INFINITY;
        }
        [] => gesture.pinch = None,
    }

    gesture.travelled += drag.length();

    if drag != Vec2::ZERO || zoom != 1.0 {
        orbit.idle = 0.0;
    } else {
        orbit.idle += time.delta_secs();
    }

    orbit.yaw -= drag.x * 0.006;
    orbit.pitch = (orbit.pitch + drag.y * 0.005).clamp(0.05, 1.45);
    orbit.dist = (orbit.dist * zoom).clamp(6.0, 40.0);

    // Drift once the visitor has let go for a few seconds.
    if orbit.idle > 4.0 {
        let ease = ((orbit.idle - 4.0) / 2.0).min(1.0);
        orbit.yaw += 0.12 * ease * time.delta_secs();
    }
}

fn apply_orbit(orbit: Res<Orbit>, mut camera: Single<&mut Transform, With<Camera3d>>) {
    let focus = Vec3::new(0.0, 2.0, 0.0);
    let offset = Vec3::new(
        orbit.pitch.cos() * orbit.yaw.sin(),
        orbit.pitch.sin(),
        orbit.pitch.cos() * orbit.yaw.cos(),
    ) * orbit.dist;
    **camera = Transform::from_translation(focus + offset).looking_at(focus, Vec3::Y);
}

fn spin(time: Res<Time>, mut q: Query<(&Spin, &mut Transform)>) {
    for (spin, mut t) in &mut q {
        let d = spin.0 * time.delta_secs();
        t.rotate(Quat::from_euler(EulerRot::XYZ, d.x, d.y, d.z));
    }
}

fn bob(time: Res<Time>, mut q: Query<(&Bob, &mut Transform)>) {
    let s = time.elapsed_secs();
    for (b, mut t) in &mut q {
        t.translation.y = b.base + 0.45 * (s * 1.3 + b.phase).sin();
    }
}

fn wander_lights(time: Res<Time>, mut q: Query<(&Wander, &mut Transform)>) {
    let s = time.elapsed_secs();
    for (w, mut t) in &mut q {
        let a = w.phase + s * w.speed;
        let r = w.radius + 1.5 * (s * 0.7 + w.phase).sin();
        t.translation = Vec3::new(a.cos() * r, w.height + 0.6 * (s * 1.1).sin(), a.sin() * r);
    }
}

#[allow(clippy::too_many_arguments)]
fn drop_orbs(
    mut commands: Commands,
    mut materials: ResMut<Assets<StandardMaterial>>,
    assets: Res<OrbAssets>,
    mut rng: ResMut<Rng>,
    gesture: Res<Gesture>,
    buttons: Res<ButtonInput<MouseButton>>,
    touches: Res<Touches>,
    window: Single<&Window, With<PrimaryWindow>>,
    camera: Single<(&Camera, &GlobalTransform)>,
    orbs: Query<(Entity, &Orb)>,
) {
    // A tap or click is a release that barely moved.
    let point = if buttons.just_released(MouseButton::Left) {
        window.cursor_position()
    } else {
        // `travelled` misses a touch that started and ended within one frame.
        let tap = |t: &&bevy::input::touch::Touch| t.distance().length() <= 8.0;
        touches.iter_just_released().find(tap).map(|t| t.position())
    };
    let Some(point) = point else { return };
    if gesture.travelled > 8.0 {
        return;
    }

    let (cam, cam_tf) = *camera;
    let Ok(ray) = cam.viewport_to_world(cam_tf, point) else { return };
    let Some(d) = ray.intersect_plane(Vec3::ZERO, InfinitePlane3d::new(Vec3::Y)) else {
        return;
    };
    let hit = ray.get_point(d);
    if hit.length() > 38.0 {
        return;
    }

    // Keep the count bounded: retire the oldest orb first.
    if orbs.iter().count() >= MAX_ORBS
        && let Some((oldest, _)) = orbs.iter().max_by(|a, b| a.1.age.total_cmp(&b.1.age))
    {
        commands.entity(oldest).despawn();
    }

    let hue = rng.next() * 360.0;
    let glow = Color::hsl(hue, 0.9, 0.6).to_linear() * 9.0;
    let spread = Vec3::new(rng.next() - 0.5, 0.0, rng.next() - 0.5) * 3.0;
    commands.spawn((
        Mesh3d(assets.mesh.clone()),
        MeshMaterial3d(materials.add(StandardMaterial {
            base_color: Color::BLACK,
            emissive: glow,
            ..default()
        })),
        Transform::from_translation(hit + Vec3::Y * 0.4),
        Orb { vel: Vec3::Y * 9.0 + spread, age: 0.0, glow },
    ));
}

fn orb_physics(
    mut commands: Commands,
    time: Res<Time>,
    mut materials: ResMut<Assets<StandardMaterial>>,
    mut q: Query<(Entity, &mut Orb, &mut Transform, &MeshMaterial3d<StandardMaterial>)>,
) {
    let dt = time.delta_secs().min(1.0 / 20.0);
    for (e, mut orb, mut t, mat) in &mut q {
        orb.age += dt;
        if orb.age > ORB_LIFE {
            materials.remove(&mat.0);
            commands.entity(e).despawn();
            continue;
        }
        orb.vel.y -= 14.0 * dt;
        t.translation += orb.vel * dt;
        if t.translation.y < 0.32 {
            t.translation.y = 0.32;
            orb.vel.y = -orb.vel.y * 0.62;
            orb.vel.x *= 0.85;
            orb.vel.z *= 0.85;
        }
        // Fade the glow over the last two seconds.
        let fade = ((ORB_LIFE - orb.age) / 2.0).clamp(0.0, 1.0);
        if fade < 1.0
            && let Some(mut m) = materials.get_mut(&mat.0)
        {
            m.emissive = orb.glow * fade;
        }
    }
}

/// Logs the frame rate every three seconds; on the page this lands in the
/// browser console, which relay.js uploads when logging is on.
fn report_fps(diagnostics: Res<DiagnosticsStore>, time: Res<Time>, mut next: Local<f32>) {
    if time.elapsed_secs() < *next {
        return;
    }
    *next = time.elapsed_secs() + 3.0;
    if let Some(fps) = diagnostics
        .get(&FrameTimeDiagnosticsPlugin::FPS)
        .and_then(|d| d.smoothed())
    {
        info!("glow-garden: fps {fps:.1}");
    }
}
