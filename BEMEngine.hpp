#ifndef BEM_ENGINE_HPP
#define BEM_ENGINE_HPP

#include <complex>
#include <vector>
#include <Eigen/Dense>

namespace BEM {

using Complex = std::complex<double>;

struct BoundarySegment {
    double x1, y1, x2, y2;
    int type;          // 0 = active signal conductor, 1 = dielectric interface, 2 = ground conductor (0V)
    int conductor_id;  // 0 = left/single signal, 1 = right signal, -1 = dielectric/ground
    double er_inside;
    double er_outside;
};

struct DielectricModel {
    double dk_ref;     // Relative permittivity at ref_freq
    double df_ref;     // Loss tangent at ref_freq
    double ref_freq;   // Measurement frequency (Hz)

    // Djordjevic-Sarkar wideband causal complex permittivity
    Complex get_complex_permittivity(double frequency) const;
};

struct SolverInput {
    double frequency = 1e9;
    double trace_width_m = 150e-6;
    double trace_spacing_m = 0.0;
    double trace_thick_m = 35e-6;
    double line_length_m = 0.05;
    double copper_roughness = 0.3e-6;  // Rq (Hammerstad) or Rz (Cannonball-Huray) in meters
    int roughness_model = 0;           // 0 = Hammerstad-Jensen, 1 = Cannonball-Huray (14-sphere)
    double port_z0 = 50.0;
    double internal_l_h_per_m = 0.0;
    double extra_dielectric_alpha_np_per_m = 0.0;
};

struct SolverResult {
    bool is_differential = false;
    double z0_single = 0.0;
    double z_odd = 0.0;
    double z_even = 0.0;
    double z_diff = 0.0;
    double z_comm = 0.0;

    double er_eff_odd = 1.0;
    double er_eff_even = 1.0;
    double delay_odd_ps_per_mm = 0.0;
    double delay_even_ps_per_mm = 0.0;

    double single_loss_db_per_cm = 0.0;
    double diff_loss_db_per_cm = 0.0;
    double comm_loss_db_per_cm = 0.0;

    double alpha_conductor_np_per_m = 0.0;
    double alpha_conductor_smooth_np_per_m = 0.0;
    double alpha_dielectric_np_per_m = 0.0;

    // Per-unit-length RLGC (modal odd/single and even)
    double r_ohm_per_m = 0.0;
    double l_h_per_m = 0.0;
    double g_s_per_m = 0.0;
    double c_f_per_m = 0.0;

    Complex s11{0.0, 0.0};
    Complex s21{1.0, 0.0};
    Complex sdd11{0.0, 0.0};
    Complex sdd21{1.0, 0.0};
    Complex scc11{0.0, 0.0};
    Complex scc21{1.0, 0.0};
};

class BEMSolver {
public:
    BEMSolver() = default;

    void set_segments(const std::vector<BoundarySegment>& segments);
    void set_substrate_material(const DielectricModel& material);
    SolverResult solve(const SolverInput& input) const;

private:
    std::vector<BoundarySegment> m_segments;
    DielectricModel m_material{4.2, 0.02, 1e9};

    Eigen::MatrixXd solve_capacitance_matrix(int num_conductors, bool vacuum_pass) const;

    static double green_halfspace(double x, double y, double xp, double yp);
    static double green_normal_deriv(double x, double y, double nx, double ny, double xp, double yp);
    static double roughness_factor(double roughness_m, double skin_depth_m, int model);
};

} // namespace BEM

#endif
