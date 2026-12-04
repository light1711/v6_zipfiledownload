#include "filament_solver.hpp"

#include <Eigen/Dense>
#include <algorithm>
#include <cctype>
#include <cmath>
#include <complex>
#include <cstdio>
#include <cstring>
#include <stdexcept>

#ifndef M_PI
#define M_PI 3.14159265358979323846
#endif

namespace si {

namespace {
constexpr double MU0 = 4.0 * M_PI * 1e-7;
constexpr double EPS0 = 8.8541878128e-12;

struct MiniParser {
    const std::string& s;
    size_t i = 0;
    explicit MiniParser(const std::string& src) : s(src) {}
    void skipWs() { while (i < s.size() && std::isspace((unsigned char)s[i])) ++i; }
    bool eat(char c) { skipWs(); if (i < s.size() && s[i] == c) { ++i; return true; } return false; }
    void expect(char c) {
        if (!eat(c)) throw std::runtime_error(std::string("expected '") + c + "' at " + std::to_string(i));
    }
    std::string str() {
        expect('"');
        std::string out;
        while (i < s.size() && s[i] != '"') out.push_back(s[i++]);
        expect('"');
        return out;
    }
    double num() {
        skipWs();
        size_t j = i;
        while (j < s.size() && (std::isdigit((unsigned char)s[j]) || s[j]=='-'||s[j]=='+'||s[j]=='.'||s[j]=='e'||s[j]=='E')) ++j;
        std::string tok = s.substr(i, j - i);
        i = j;
        return std::stod(tok);
    }
    template <typename Cb>
    void objArray(Cb cb) {
        expect('[');
        if (eat(']')) return;
        do { expect('{'); cb(*this); expect('}'); } while (eat(','));
        expect(']');
    }
};
}  // namespace

FilamentModel fromJson(const std::string& json) {
    FilamentModel m;
    m.rho = 1.68e-8;
    m.total_width_m = 0.0;
    MiniParser p(json);
    p.expect('{');

    auto parseRect = [](MiniParser& p, Rect& r) {
        p.expect('{');
        while (true) {
            std::string k = p.str(); p.expect(':');
            if (k == "cx") r.cx = p.num();
            else if (k == "cy") r.cy = p.num();
            else if (k == "w") r.w = p.num();
            else if (k == "h") r.h = p.num();
            if (!p.eat(',')) break;
        }
        p.expect('}');
    };

    auto parseDielectric = [](MiniParser& p, DielectricLayer& d) {
        d = DielectricLayer{0, 0, 4.2, 0.02, 0.0, ""};
        p.expect('{');
        while (true) {
            std::string k = p.str(); p.expect(':');
            if (k == "z_top") d.z_top = p.num();
            else if (k == "z_bottom") d.z_bottom = p.num();
            else if (k == "dk") d.dk = p.num();
            else if (k == "tand") d.tand = p.num();
            else if (k == "conductivity") d.conductivity = p.num();
            else if (k == "label") d.label = p.str();
            if (!p.eat(',')) break;
        }
        p.expect('}');
    };

    while (true) {
        std::string key = p.str(); p.expect(':');
        if (key == "signal")          p.objArray([&](MiniParser& q){ Rect r{0,0,0,0}; parseRect(q, r); m.signal.push_back(r); });
        else if (key == "reference")  p.objArray([&](MiniParser& q){ Rect r{0,0,0,0}; parseRect(q, r); m.reference.push_back(r); });
        else if (key == "dielectrics")p.objArray([&](MiniParser& q){ DielectricLayer d; parseDielectric(q, d); m.dielectrics.push_back(d); });
        else if (key == "rho")        m.rho = p.num();
        else if (key == "total_width_m") m.total_width_m = p.num();
        else p.num();
        if (!p.eat(',')) break;
    }
    p.expect('}');
    for (const auto& r : m.signal) {
        if (r.cx + r.w * 0.5 > m.total_width_m) m.total_width_m = r.cx + r.w * 0.5;
    }
    return m;
}

std::complex<double> internalInductance(const FilamentModel& model, double freq_hz) {
    const int Ns = (int)model.signal.size();
    const int Nr = (int)model.reference.size();
    const int N = Ns + Nr;
    if (N == 0) return {0.0, 0.0};

    const double omega = 2.0 * M_PI * freq_hz;

    std::vector<double> area(N), cx(N), cy(N);
    for (int i = 0; i < Ns; ++i) {
        area[i] = model.signal[i].w * model.signal[i].h;
        cx[i] = model.signal[i].cx; cy[i] = model.signal[i].cy;
    }
    for (int i = 0; i < Nr; ++i) {
        area[Ns + i] = model.reference[i].w * model.reference[i].h;
        cx[Ns + i] = model.reference[i].cx; cy[Ns + i] = model.reference[i].cy;
    }

    Eigen::MatrixXcd Lp(N, N);
    Eigen::MatrixXcd R(N, N);
    R.setZero();

    for (int i = 0; i < N; ++i) {
        double r_eq = std::sqrt(std::max(area[i], 1e-20) / M_PI);
        double r_dc = model.rho / std::max(area[i], 1e-20);
        double skin_depth = std::sqrt(2.0 * model.rho / (omega * MU0 + 1e-30));
        double r_hf = r_dc * (r_eq / std::max(2.0 * skin_depth, 1e-12));
        double r = (freq_hz <= 0.0) ? r_dc : std::max(r_dc, std::min(r_hf, r_dc * 100.0));
        R(i, i) = {r, 0.0};

        for (int j = 0; j < N; ++j) {
            double dx = cx[i] - cx[j];
            double dy = cy[i] - cy[j];
            double d = std::sqrt(dx * dx + dy * dy);
            double reff = (i == j) ? r_eq : std::max(d, 1e-20);
            if (i == j) {
                double f = (skin_depth < r_eq) ? (skin_depth / r_eq) : 1.0;
                Lp(i, j) = {(MU0 / (8.0 * M_PI)) * f, 0.0};
            } else {
                double lp = (MU0 / (2.0 * M_PI)) * std::log(2.0 * reff / std::max(r_eq, 1e-20));
                Lp(i, j) = {lp, 0.0};
            }
        }
    }

    Eigen::MatrixXcd A = R + std::complex<double>(0.0, omega) * Lp;
    Eigen::MatrixXcd G = Eigen::MatrixXcd::Zero(N + 2, N + 2);
    G.topLeftCorner(N, N) = A;
    Eigen::VectorXcd b = Eigen::VectorXcd::Zero(N + 2);
    for (int i = 0; i < Ns; ++i) { G(N, i) = 1.0; G(i, N) = 1.0; }
    for (int i = 0; i < Nr; ++i) { G(N + 1, Ns + i) = 1.0; G(Ns + i, N + 1) = 1.0; }
    b(N) = 1.0;
    b(N + 1) = -1.0;

    Eigen::VectorXcd sol = G.fullPivLu().solve(b);
    if (sol.size() != N + 2 || !std::isfinite(sol(0).real())) return {0.0, 0.0};

    Eigen::VectorXcd I = sol.head(N);
    Eigen::VectorXcd V = A * I;
    std::complex<double> Zsum(0.0, 0.0);
    for (int i = 0; i < Ns; ++i) Zsum += V(i);
    std::complex<double> Zint = Zsum / (double)Ns;
    return {Zint.imag() / (omega + 1e-30), Zint.real()};
}

double dielectricLossPerMeter(const FilamentModel& model, double freq_hz) {
    const double omega = 2.0 * M_PI * freq_hz;
    double alpha_d = 0.0;
    double signal_x = 0.0;
    for (const auto& r : model.signal) signal_x += r.w;
    for (const auto& d : model.dielectrics) {
        double t = std::max(std::fabs(d.z_top - d.z_bottom), 1e-12);
        double c_i = EPS0 * d.dk * signal_x / t;
        alpha_d += 0.5 * omega * c_i * d.tand;
        if (d.conductivity > 0.0) {
            alpha_d += 0.5 * d.conductivity * std::sqrt(MU0 / (EPS0 * std::max(d.dk, 1e-3)));
        }
    }
    return alpha_d;
}

}  // namespace si
