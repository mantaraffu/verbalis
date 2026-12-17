// VERBALIS — involucro della scultura (28BYJ-48 + ESP32 DevKit 38 pin + ULN2003)
//
// Una molla a trazione, a vista nel canale superiore, è sospesa tra due tiranti.
// Ogni tirante entra nella torre del proprio lato, scende in un condotto a "C"
// e torna nel vano sotto, dove si avvolge su una puleggia a due gole calettata
// sull'albero del 28BYJ-48. Ruotando, la puleggia avvolge entrambi i tiranti e
// la molla si allunga in modo simmetrico.
//
// Assi: X = lunghezza, Y = larghezza, Z = altezza. Origine al centro della base.
//
// Esportazione (da terminale, nella cartella di questo file):
//   openscad -D 'part="scocca"'      -o scocca.stl      verbalis_case.scad
//   openscad -D 'part="boccola"'     -o boccola.stl     verbalis_case.scad   (stampare ×2)
//   openscad -D 'part="sportellino"' -o sportellino.stl verbalis_case.scad
//   openscad -D 'part="puleggia"'    -o puleggia.stl    verbalis_case.scad
//
// Stampa: PLA o PETG, 0,2 mm, nessun supporto. Ogni pezzo è già orientato per il piatto.
//
// Da acquistare:
//   - molla a trazione Ø10 × 60 mm, filo 0,5 mm, k ≈ 0,08–0,1 N/mm, con ganci
//   - trecciato PE (dyneema) 0,3 mm per i tiranti
//   - opzionale: tubo PTFE 2/1 mm da inserire nei condotti delle torri
//   - 2 viti M3×8 + 2 dadi M3 per il motore

part = "assembly"; // assembly | scocca | boccola | sportellino | puleggia

$fn = 64;
eps = 0.01;

// ---------- Dimensioni generali ----------
wall      = 3;
inner_w   = 54;                 // larghezza interna (Y)
W         = inner_w + 2 * wall; // 60
bay_len   = 150;                // lunghezza del vano elettronica e del canale (X)
tower_len = 15;
L         = bay_len + 2 * tower_len; // 180
x_in      = bay_len / 2;        // faccia interna delle torri

H_tower   = 72;
H_walls   = 62;                 // sponde del canale
deck_bot  = 44;
deck_top  = 46.5;

fit       = 0.2;                // gioco per gli incastri

// ---------- Motore 28BYJ-48 ----------
motor_z      = 21;   // centro del corpo
motor_r      = 14;
shaft_off    = 8;    // albero sopra il centro
shaft_z      = motor_z + shaft_off;
motor_hole_x = 17.5; // interasse alette 35 mm
rib_y0       = 1.5;  // costola di supporto: y 1.5–4
rib_y1       = 4;    // la flangia del motore appoggia su questa faccia
rib_half     = 23;
wire_cover_w = 18;   // copertura blu dei fili, sotto il corpo

// ---------- Puleggia ----------
pulley_y0 = 6.6;     // inizio puleggia lungo l'albero
pulley_r  = 6;       // raggio del fondo gola
// Gole (centri in Y): 9.1 tirante sinistro, 13.5 tirante destro
groove_l_y = pulley_y0 + 2.5;
groove_r_y = pulley_y0 + 6.9;

// ---------- Tiranti e condotti ----------
spring_z  = 55.5;              // asse della molla
low_l_z   = shaft_z + pulley_r; // sinistro: tangente superiore (35)
low_r_z   = shaft_z - pulley_r; // destro: tangente inferiore (23)
cond_r    = 1.3;               // Ø2.6: tiranti nudi o tubo PTFE 2 mm
bend_R    = 8;
bend_a    = 1;
x_v       = x_in + bend_a + bend_R; // tratto verticale del condotto (84)

// ---------- Sede delle boccole ----------
pocket_r  = 18;
pocket_z  = 42;
boccola_flange_r = 21;
boccola_plug_d   = (L / 2) - (x_v + cond_r + 0.7); // il tappo non tocca il tirante

// ---------- Schede (verticali, contro la parete -Y) ----------
bench_w    = 8;                // panca y -27..-19
bench_top  = 9;
board_z    = 6;                // fondo della scanalatura
pcb_y0     = -23.5;
pcb_y1     = -21.5;
esp_x      = [-75.5, -19];
uln_x      = [37.5, 73.5];

// ---------- Sportellino ----------
lid_t      = 2;
rebate     = 1.5;
lid_x      = x_in + rebate - fit;
lid_y0     = -inner_w / 2 + bench_w - rebate + fit; // -20.3
lid_y1     =  inner_w / 2 + rebate - fit;           //  28.3
snap_x     = [-50, 0, 50];

// =====================================================================

module profile2d() {
    offset(r = 3) offset(delta = -3) polygon([
        [-L/2, 0], [L/2, 0], [L/2, H_tower - 6], [L/2 - 6, H_tower],
        [x_in, H_tower], [x_in - 5, H_walls], [-x_in + 5, H_walls],
        [-x_in, H_tower], [-L/2 + 6, H_tower], [-L/2, H_tower - 6]
    ]);
}

// Goccia con la punta tagliata: stampabile senza supporti con l'asse orizzontale.
module teardrop2d(r) {
    intersection() {
        hull() { circle(r); translate([0, r * sqrt(2)]) square(0.01, center = true); }
        translate([-r, -r]) square([2 * r, 2 * r]);
    }
}

function arc(c, r, a0, a1, s, y) =
    [for (a = [a0 : (a1 - a0) / 8 : a1]) [s * (c[0] + r * sin(a)), y, c[1] + r * cos(a)]];

function conduit_pts(s, y_exit, z_low) = concat(
    [[s * (x_in - 2), 0, spring_z]],
    arc([x_in + bend_a, spring_z - bend_R], bend_R, 0, 90, s, 0),
    arc([x_in + bend_a, z_low + bend_R], bend_R, 90, 180, s, y_exit),
    [[s * (x_in - 2), y_exit, z_low]]
);

module path(pts, r) {
    for (i = [0 : len(pts) - 2])
        hull() { translate(pts[i]) sphere(r, $fn = 16); translate(pts[i + 1]) sphere(r, $fn = 16); }
}

module conduits() {
    path(conduit_pts(-1, groove_l_y, low_l_z), cond_r);
    path(conduit_pts( 1, groove_r_y, low_r_z), cond_r);
}

module pockets() {
    depth = L / 2 - x_v;
    for (s = [-1, 1])
        translate([s > 0 ? x_v : -L/2 - 1, 0, pocket_z])
            rotate([90, 0, 90]) linear_extrude(depth + 1) teardrop2d(pocket_r);
}

module usb_tunnel() {
    translate([-L/2 - 1, -28.5, 16]) cube([tower_len + 2, 8, 12]);
}

module rib() {
    difference() {
        translate([-rib_half, rib_y0, 0]) cube([2 * rib_half, rib_y1 - rib_y0, deck_bot + eps]);
        // passaggio del corpo motore e della copertura dei fili
        translate([0, rib_y0 - 1, motor_z]) rotate([-90, 0, 0]) cylinder(r = motor_r + 0.6, h = 5);
        translate([-wire_cover_w / 2, rib_y0 - 1, -1]) cube([wire_cover_w, 5, motor_z + 1]);
        for (s = [-1, 1])
            translate([s * motor_hole_x, rib_y0 - 1, motor_z]) rotate([-90, 0, 0]) cylinder(d = 3.3, h = 5, $fn = 24);
    }
}

module bench() {
    difference() {
        translate([-x_in, -inner_w / 2 - eps, 0]) cube([bay_len, bench_w + eps, bench_top]);
        for (r = [esp_x, uln_x])
            translate([r[0], pcb_y0, board_z]) cube([r[1] - r[0], pcb_y1 - pcb_y0, 10]);
    }
}

module scocca() {
    difference() {
        union() {
            difference() {
                union() {
                    difference() {
                        rotate([90, 0, 0]) linear_extrude(W, center = true) profile2d();
                        translate([-x_in, -inner_w / 2, -1]) cube([bay_len, inner_w, deck_bot + 1]);
                        translate([-x_in, -inner_w / 2, deck_top]) cube([bay_len, inner_w, 100]);
                    }
                    bench();
                }
                // battuta dello sportellino
                translate([-x_in - rebate, lid_y0 - fit, -1]) cube([bay_len + 2 * rebate, lid_y1 - lid_y0 + 2 * fit, lid_t + 1]);
            }
            rib();
        }
        conduits();
        pockets();
        usb_tunnel();
        // incavi per gli scatti dello sportellino
        for (x = snap_x, y = [lid_y0 - fit, lid_y1 + fit])
            translate([x, y, lid_t / 2]) sphere(0.7, $fn = 16);
    }
}

module boccola() {
    // stampata con la flangia sul piatto
    union() {
        hull() {
            cylinder(r = boccola_flange_r - 1, h = 2);
            cylinder(r = boccola_flange_r, h = 1);
        }
        difference() {
            cylinder(r = pocket_r - fit, h = 2 + boccola_plug_d);
            translate([0, 0, 2]) cylinder(r = pocket_r - fit - 1.6, h = boccola_plug_d + 1);
        }
        // nervature di schiacciamento per l'incastro
        for (a = [0 : 60 : 359])
            rotate(a) translate([pocket_r - fit, 0, 2]) cylinder(r = 0.35, h = boccola_plug_d, $fn = 12);
        // anello decorativo come nel concept
        difference() {
            cylinder(r = 9, h = 2.8);
            translate([0, 0, -1]) cylinder(r = 6, h = 5);
        }
    }
}

module sportellino() {
    difference() {
        translate([-lid_x, lid_y0, 0]) cube([2 * lid_x, lid_y1 - lid_y0, lid_t]);
        // fessure per le gambe della costola del motore
        for (s = [-1, 1])
            translate([s > 0 ? wire_cover_w / 2 - 0.3 : -rib_half - 0.3, rib_y0 - 0.3, -1])
                cube([rib_half - wire_cover_w / 2 + 0.6, rib_y1 - rib_y0 + 0.6, lid_t + 2]);
        // tacca per l'unghia
        translate([0, lid_y1, -1]) cylinder(r = 6, h = lid_t + 2);
    }
    for (x = snap_x, y = [lid_y0, lid_y1])
        if (!(x == 0 && y == lid_y1))
            translate([x, y, lid_t / 2]) sphere(0.5, $fn = 16);
}

module puleggia() {
    difference() {
        rotate_extrude($fn = 96) polygon([
            [0, 0], [7.5, 0], [7.5, 0.6], [pulley_r, 2.1], [pulley_r, 2.9], [7.5, 4.4],
            [7.5, 5.0], [pulley_r, 6.5], [pulley_r, 7.3], [7.5, 8.8], [7.5, 9.4], [0, 9.4]
        ]);
        // foro a doppio piatto per l'albero Ø5 (piatti a 3 mm)
        translate([0, 0, -1]) intersection() {
            cylinder(d = 5.2, h = 12, $fn = 48);
            translate([-3.2 / 2, -3, 0]) cube([3.2, 6, 12]);
        }
        // ancoraggio dei tiranti: foro radiale nella gola + foro assiale per il nodo
        for (g = [[0, 2.5], [180, 6.9]])
            rotate(g[0]) {
                translate([4.2, 0, -1]) cylinder(d = 1.5, h = 12, $fn = 16);
                translate([3.6, 0, g[1]]) rotate([0, 90, 0]) cylinder(d = 1.4, h = 4, $fn = 16);
            }
    }
}

// ---------- Ingombri di riferimento (solo in assembly) ----------
module ghosts() {
    // 28BYJ-48
    color("silver") translate([0, rib_y1, motor_z]) rotate([90, 0, 0]) cylinder(r = motor_r, h = 19);
    color("steelblue") translate([-wire_cover_w / 2 + 0.5, rib_y1 - 17, 3.5]) cube([wire_cover_w - 1, 16, 10]);
    color("silver") translate([-21, rib_y1, motor_z - 3.5]) cube([42, 0.8, 7]);
    color("gold") translate([0, rib_y1, shaft_z]) rotate([-90, 0, 0]) cylinder(d = 5, h = 11.3);
    // ESP32 DevKit 38 pin
    color("darkgreen") translate([-74.5, -23.3, board_z]) cube([55, 1.6, 28]);
    color("gray") translate([-74.5, -26.5, board_z + 8]) cube([10, 3.2, 12]);
    // ULN2003
    color("green") translate([38, -23.3, board_z]) cube([35, 1.6, 32]);
    // molla
    color("orange") translate([-30, 0, spring_z]) rotate([0, 90, 0]) cylinder(r = 5, h = 60);
    // tiranti
    color("red") {
        path([[-30, 0, spring_z], [-x_in + 2, 0, spring_z]], 0.3);
        path([[30, 0, spring_z], [x_in - 2, 0, spring_z]], 0.3);
        path([[-x_in + 2, groove_l_y, low_l_z], [0, groove_l_y, low_l_z]], 0.3);
        path([[x_in - 2, groove_r_y, low_r_z], [0, groove_r_y, low_r_z]], 0.3);
    }
}

module assembly() {
    color("dimgray", 0.6) scocca();
    for (s = [-1, 1])
        color("darkslategray") translate([s * (L / 2 + 25), 0, pocket_z]) rotate([0, -s * 90, 0])
            rotate([0, 0, 0]) boccola();
    color("dimgray") translate([0, 0, -30]) sportellino();
    color("white") translate([0, pulley_y0, shaft_z]) rotate([-90, 0, 0]) puleggia();
    ghosts();
}

if (part == "scocca")           scocca();
else if (part == "boccola")     boccola();
else if (part == "sportellino") sportellino();
else if (part == "puleggia")    puleggia();
else                            assembly();
