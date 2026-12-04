#include "BEMEngine.hpp"
#include <algorithm>
#include <cmath>

namespace BEM {

namespace {
constexpr double PI = 3.14159265358979323846;
constexpr double EPS0 = 8.8541878128e-12;   // F/m
constexpr double MU0 = 4.0 * PI * 1e-7;     // H/m
constexpr double SIGMA_CU = 5.8e7;          // Copper conductivity (S/m)

struct ModalMetrics {
    Complex z0;
    Complex gamma;
    Complex s11;
    Complex s21;
    double loss_db_per_cm;
    double alpha_c_np_per_m;
    double alpha_d_np_per_m;
};

ModalMetrics compute_modal_line(
    double R, double L, double G, double C,
    double freq, double length_m, double port_z0
) {
    const double omega = 2.0 * PI * freq;
    const Complex z_series(R, omega * L);
    const Complex y_shunt(G, omega * C);

    const Complex z0 = std::sqrt(z_series / y_shunt);
    const Complex gamma = std::sqrt(z_series * y_shunt);

    const Complex gl = gamma * length_m;
    const Complex cosh_gl = std::cosh(gl);
    const Complex sinh_gl = std::sinh(gl);

    const Complex denom = 2.0 * cosh_gl + (z0 / port_z0 + port_z0 / z0) * sinh_gl;
    const Complex s11 = ((z0 / port_z0 - port_z0 / z0) * sinh_gl) / denom;
    const Complex s21 = 2.0 / denom;

    const double z0_mag = std::max(z0.real(), 1e-6);
    const double alpha_c = R / (2.0 * z0_mag);
    const double alpha_d = 0.5 * G * z0_mag;
    const double loss_db_per_cm = -20.0 * std::log10(std::exp(-gamma.real() * 0.01));
    return {z0, gamma, s11, s21, loss_db_per_cm, alpha_c, alpha_d};
}
} // namespace

Complex DielectricModel::get_complex_permittivity(double frequency) const {
    if (frequency <= 0.0) {
        return Complex(dk_ref, -dk_ref * df_ref);
    }
    constexpr double f1 = 1.0e4;
    constexpr double f2 = 1.0e12;
    const double log_span = std::log(f2 / f1);

    const Complex j(0.0, 1.0);
    const Complex pole_ref = std::log((f2 + j * ref_freq) / (f1 + j * ref_freq)) / log_span;
    const Complex pole_f   = std::log((f2 + j * frequency) / (f1 + j * frequency)) / log_span;

    const double eps_double_prime_ref = dk_ref * df_ref;
    const double delta_eps = -eps_double_prime_ref / pole_ref.imag();
    const double eps_inf = dk_ref - delta_eps * pole_ref.real();

    const Complex eps_complex = eps_inf + delta_eps * pole_f;
    return Complex(eps_complex.real(), -std::abs(eps_complex.imag()));
}

void BEMSolver::set_segments(const std::vector<BoundarySegment>& segments) {
    m_segments = segments;
}

void BEMSolver::set_substrate_material(const DielectricModel& material) {
    m_material = material;
}

double BEMSolver::roughness_factor(double roughness_m, double skin_depth_m, int model) {
    if (roughness_m <= 0.0 || skin_depth_m <= 0.0) return 1.0;
    if (model == 1) {
        // Cannonball-Huray 14-sphere snowball stack approximation (input is Rz in meters)
        const double r_sphere = roughness_m / 16.73;
        const double a_tile = 4.0 * r_sphere * r_sphere;
        const double x = r_sphere / skin_depth_m;
        const double num = 14.0 * 3.0 * PI * r_sphere * r_sphere;
        const double den = a_tile * (1.0 + 1.0 / x + 1.0 / (2.0 * x * x));
        return 1.0 + num / std::max(den, 1e-24);
    }
    // Hammerstad-Jensen (input is Rq RMS in meters)
    const double ratio = roughness_m / skin_depth_m;
    return 1.0 + (2.0 / PI) * std::atan(1.4 * ratio * ratio);
}

double BEMSolver::green_halfspace(double x, double y, double xp, double yp) {
    const double dx = x - xp;
    const double dy_real = y - yp;
    const double dy_img  = y + yp;
    const double r2_real = dx * dx + dy_real * dy_real;
    const double r2_img  = dx * dx + dy_img * dy_img;
    if (r2_real < 1e-24) return 0.0;
    return (1.0 / (4.0 * PI)) * std::log(r2_img / r2_real);
}

double BEMSolver::green_normal_deriv(double x, double y, double nx, double ny, double xp, double yp) {
    const double dx = x - xp;
    const double dy_real = y - yp;
    const double dy_img  = y + yp;
    const double r2_real = dx * dx + dy_real * dy_real;
    const double r2_img  = dx * dx + dy_img * dy_img;
    if (r2_real < 1e-24) return 0.0;

    const double gx = (1.0 / (2.0 * PI)) * ((dx / r2_img) - (dx / r2_real));
    const double gy = (1.0 / (2.0 * PI)) * ((dy_img / r2_img) - (dy_real / r2_real));
    return gx * nx + gy * ny;
}

Eigen::MatrixXd BEMSolver::solve_capacitance_matrix(int num_conductors, bool vacuum_pass) const {
    const int n = static_cast<int>(m_segments.size());
    Eigen::MatrixXd C_mat = Eigen::MatrixXd::Zero(num_conductors, num_conductors);
    if (n == 0 || num_conductors <= 0) return C_mat;

    Eigen::MatrixXd A = Eigen::MatrixXd::Zero(n, n);

    constexpr double gp[4] = {-0.8611363116, -0.3399810436, 0.3399810436, 0.8611363116};
    constexpr double gw[4] = { 0.3478548451,  0.6521451549, 0.6521451549, 0.3478548451};

    for (int i = 0; i < n; ++i) {
        const auto& si = m_segments[i];
        const double xm = 0.5 * (si.x1 + si.x2);
        const double ym = 0.5 * (si.y1 + si.y2);
        const double tx = si.x2 - si.x1;
        const double ty = si.y2 - si.y1;
        const double len_i = std::hypot(tx, ty);
        const double nx = ty / len_i;
        const double ny = -tx / len_i;

        if (si.type == 0 || si.type == 2) {
            for (int j = 0; j < n; ++j) {
                const auto& sj = m_segments[j];
                const double len_j = std::hypot(sj.x2 - sj.x1, sj.y2 - sj.y1);
                if (i == j) {
                    const double self_term = (len_i / (2.0 * PI)) * (1.0 - std::log(0.5 * len_i));
                    const double img_term  = -(len_i / (4.0 * PI)) * std::log(4.0 * std::max(ym * ym, 1e-18));
                    A(i, j) = (self_term + img_term) / EPS0;
                } else {
                    double integral = 0.0;
                    for (int q = 0; q < 4; ++q) {
                        const double t = 0.5 * (gp[q] + 1.0);
                        const double xp = sj.x1 + t * (sj.x2 - sj.x1);
                        const double yp = sj.y1 + t * (sj.y2 - sj.y1);
                        integral += gw[q] * green_halfspace(xm, ym, xp, yp);
                    }
                    A(i, j) = (0.5 * len_j * integral) / EPS0;
                }
            }
        } else {
            const double er1 = vacuum_pass ? 1.0 : si.er_inside;
            const double er2 = vacuum_pass ? 1.0 : si.er_outside;
            const double diff_er = er1 - er2;

            for (int j = 0; j < n; ++j) {
                if (i == j) {
                    A(i, j) = (er1 + er2) / (2.0 * EPS0);
                } else if (std::abs(diff_er) > 1e-9) {
                    const auto& sj = m_segments[j];
                    const double len_j = std::hypot(sj.x2 - sj.x1, sj.y2 - sj.y1);
                    double d_integral = 0.0;
                    for (int q = 0; q < 4; ++q) {
                        const double t = 0.5 * (gp[q] + 1.0);
                        const double xp = sj.x1 + t * (sj.x2 - sj.x1);
                        const double yp = sj.y1 + t * (sj.y2 - sj.y1);
                        d_integral += gw[q] * green_normal_deriv(xm, ym, nx, ny, xp, yp);
                    }
                    A(i, j) = diff_er * (0.5 * len_j * d_integral) / EPS0;
                }
            }
        }
    }

    const Eigen::PartialPivLU<Eigen::MatrixXd> lu(A);

    for (int active_cond = 0; active_cond < num_conductors; ++active_cond) {
        Eigen::VectorXd b = Eigen::VectorXd::Zero(n);
        for (int i = 0; i < n; ++i) {
            if (m_segments[i].type == 0 && m_segments[i].conductor_id == active_cond) {
                b(i) = 1.0;
            }
        }

        const Eigen::VectorXd sigma = lu.solve(b);

        for (int i = 0; i < n; ++i) {
            if (m_segments[i].type == 0) {
                const int target_cond = m_segments[i].conductor_id;
                if (target_cond >= 0 && target_cond < num_conductors) {
                    const double len_i = std::hypot(m_segments[i].x2 - m_segments[i].x1,
                                                    m_segments[i].y2 - m_segments[i].y1);
                    const double er_ext = vacuum_pass ? 1.0 : m_segments[i].er_outside;
                    C_mat(target_cond, active_cond) += er_ext * sigma(i) * len_i;
                }
            }
        }
    }

    return C_mat;
}

SolverResult BEMSolver::solve(const SolverInput& input) const {
    SolverResult out{};
    if (m_segments.empty()) return out;

    int max_cond_id = 0;
    for (const auto& s : m_segments) {
        if (s.type == 0) {
            max_cond_id = std::max(max_cond_id, s.conductor_id);
        }
    }
    const int num_conductors = max_cond_id + 1;

    const double f = std::max(input.frequency, 1.0e5);
    const double omega = 2.0 * PI * f;

    const Complex eps_f = m_material.get_complex_permittivity(f);
    const double er_sub = std::max(eps_f.real(), 1.0001);
    const double tan_delta = std::abs(eps_f.imag()) / er_sub;

    const Eigen::MatrixXd C_mat  = solve_capacitance_matrix(num_conductors, false);
    const Eigen::MatrixXd C0_mat = solve_capacitance_matrix(num_conductors, true);
    if (C_mat(0, 0) <= 0.0 || C0_mat(0, 0) <= 0.0) return out;

    const Eigen::MatrixXd L_ext = (MU0 * EPS0) * C0_mat.inverse();

    const double skin_depth = std::sqrt(2.0 / (omega * MU0 * SIGMA_CU));
    const double perimeter = 2.0 * (input.trace_width_m + input.trace_thick_m);
    const double r_dc = 1.0 / (SIGMA_CU * std::max(input.trace_width_m * input.trace_thick_m, 1e-18));
    const double r_skin = 1.0 / (SIGMA_CU * skin_depth * std::max(perimeter, 1e-9));
    const double r_smooth = std::hypot(r_dc, r_skin);
    const double k_rough = roughness_factor(input.copper_roughness, skin_depth, input.roughness_model);
    const double R_base = r_smooth * k_rough;

    if (num_conductors == 1) {
        out.is_differential = false;
        const double C = C_mat(0, 0);
        const double L = L_ext(0, 0) + input.internal_l_h_per_m;
        const double er_eff = C / C0_mat(0, 0);
        const double q_fill = std::clamp((er_eff - 1.0) / (er_sub - 1.0), 0.0, 1.0);
        double G = omega * C * (q_fill * (er_sub / er_eff) * tan_delta);
        if (input.extra_dielectric_alpha_np_per_m > 0.0) {
            const double z_est = std::sqrt(L / C);
            G = std::max(G, (2.0 * input.extra_dielectric_alpha_np_per_m) / std::max(z_est, 1.0));
        }

        const auto m = compute_modal_line(R_base, L, G, C, f, input.line_length_m, input.port_z0);
        out.z0_single = m.z0.real();
        out.z_odd = out.z0_single;
        out.z_even = out.z0_single;
        out.z_diff = 2.0 * out.z0_single;
        out.z_comm = 0.5 * out.z0_single;
        out.er_eff_odd = er_eff;
        out.er_eff_even = er_eff;
        out.delay_odd_ps_per_mm = (std::sqrt(L * C) * 1e12) / 1000.0;
        out.delay_even_ps_per_mm = out.delay_odd_ps_per_mm;
        out.single_loss_db_per_cm = m.loss_db_per_cm;
        out.diff_loss_db_per_cm = m.loss_db_per_cm;
        out.comm_loss_db_per_cm = m.loss_db_per_cm;
        out.alpha_conductor_np_per_m = m.alpha_c_np_per_m;
        out.alpha_conductor_smooth_np_per_m = m.alpha_c_np_per_m / std::max(k_rough, 1.0);
        out.alpha_dielectric_np_per_m = m.alpha_d_np_per_m;
        out.r_ohm_per_m = R_base;
        out.l_h_per_m = L;
        out.g_s_per_m = G;
        out.c_f_per_m = C;
        out.s11 = m.s11;
        out.s21 = m.s21;
        out.sdd11 = m.s11;
        out.sdd21 = m.s21;
        return out;
    }

    out.is_differential = true;
    const double Cs  = 0.5 * (C_mat(0, 0) + C_mat(1, 1));
    const double Cm  = 0.5 * (C_mat(0, 1) + C_mat(1, 0));
    const double C0s = 0.5 * (C0_mat(0, 0) + C0_mat(1, 1));
    const double C0m = 0.5 * (C0_mat(0, 1) + C0_mat(1, 0));
    const double Ls  = 0.5 * (L_ext(0, 0) + L_ext(1, 1)) + input.internal_l_h_per_m;
    const double Lm  = 0.5 * (L_ext(0, 1) + L_ext(1, 0));

    const double C_odd   = Cs - Cm;
    const double C0_odd  = C0s - C0m;
    const double L_odd   = Ls - Lm;
    const double er_eff_odd = C_odd / C0_odd;

    const double C_even  = Cs + Cm;
    const double C0_even = C0s + C0m;
    const double L_even  = Ls + Lm;
    const double er_eff_even = C_even / C0_even;

    const double coupling_factor = (input.trace_width_m > 0.0)
        ? std::exp(-input.trace_spacing_m / input.trace_width_m)
        : 0.0;
    const double R_odd  = R_base * (1.0 + 0.15 * coupling_factor);
    const double R_even = R_base * (1.0 - 0.05 * coupling_factor);

    const double q_odd  = std::clamp((er_eff_odd  - 1.0) / (er_sub - 1.0), 0.0, 1.0);
    const double q_even = std::clamp((er_eff_even - 1.0) / (er_sub - 1.0), 0.0, 1.0);
    const double G_odd  = omega * C_odd  * (q_odd  * (er_sub / er_eff_odd)  * tan_delta);
    const double G_even = omega * C_even * (q_even * (er_sub / er_eff_even) * tan_delta);
    const double G_single = omega * Cs * (q_even * (er_sub / (Cs / C0s)) * tan_delta);

    const auto odd_line    = compute_modal_line(R_odd,  L_odd,  G_odd,    C_odd,  f, input.line_length_m, input.port_z0);
    const auto even_line   = compute_modal_line(R_even, L_even, G_even,   C_even, f, input.line_length_m, input.port_z0);
    const auto single_line = compute_modal_line(R_base, Ls,     G_single, Cs,     f, input.line_length_m, input.port_z0);

    out.z0_single = single_line.z0.real();
    out.z_odd     = odd_line.z0.real();
    out.z_even    = even_line.z0.real();
    out.z_diff    = 2.0 * out.z_odd;
    out.z_comm    = 0.5 * out.z_even;

    out.er_eff_odd  = er_eff_odd;
    out.er_eff_even = er_eff_even;
    out.delay_odd_ps_per_mm  = (std::sqrt(L_odd  * C_odd)  * 1e12) / 1000.0;
    out.delay_even_ps_per_mm = (std::sqrt(L_even * C_even) * 1e12) / 1000.0;

    out.single_loss_db_per_cm = single_line.loss_db_per_cm;
    out.diff_loss_db_per_cm   = odd_line.loss_db_per_cm;
    out.comm_loss_db_per_cm   = even_line.loss_db_per_cm;
    out.alpha_conductor_np_per_m  = odd_line.alpha_c_np_per_m;
    out.alpha_conductor_smooth_np_per_m = odd_line.alpha_c_np_per_m / std::max(k_rough, 1.0);
    out.alpha_dielectric_np_per_m = odd_line.alpha_d_np_per_m;

    out.r_ohm_per_m = R_odd;
    out.l_h_per_m   = L_odd;
    out.g_s_per_m   = G_odd;
    out.c_f_per_m   = C_odd;

    out.s11   = single_line.s11;
    out.s21   = single_line.s21;
    out.sdd11 = odd_line.s11;
    out.sdd21 = odd_line.s21;
    out.scc11 = even_line.s11;
    out.scc21 = even_line.s21;

    return out;
}

} // namespace BEM
