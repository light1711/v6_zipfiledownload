// solver.cpp
// C ABI JSON wrapper around BEM::BEMSolver for WebAssembly (`_solve_json`).
#include "BEMEngine.hpp"
#include <cctype>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <stdexcept>
#include <string>
#include <vector>

namespace {

struct JsonReader {
    const std::string& s;
    size_t i = 0;
    explicit JsonReader(const std::string& src) : s(src) {}
    void skip() { while (i < s.size() && std::isspace((unsigned char)s[i])) ++i; }
    bool eat(char c) { skip(); if (i < s.size() && s[i] == c) { ++i; return true; } return false; }
    void expect(char c) {
        if (!eat(c)) throw std::runtime_error("JSON parse error");
    }
    std::string str() {
        expect('"');
        std::string out;
        while (i < s.size() && s[i] != '"') {
            if (s[i] == '\\' && i + 1 < s.size()) ++i;
            out.push_back(s[i++]);
        }
        expect('"');
        return out;
    }
    double num() {
        skip();
        size_t j = i;
        while (j < s.size() && (std::isdigit((unsigned char)s[j]) || s[j]=='-'||s[j]=='+'||s[j]=='.'||s[j]=='e'||s[j]=='E')) ++j;
        double v = std::stod(s.substr(i, j - i));
        i = j;
        return v;
    }
    void skipValue() {
        skip();
        if (i >= s.size()) return;
        if (s[i] == '"') { str(); }
        else if (s[i] == '{') {
            eat('{');
            if (!eat('}')) {
                do { str(); expect(':'); skipValue(); } while (eat(','));
                expect('}');
            }
        } else if (s[i] == '[') {
            eat('[');
            if (!eat(']')) {
                do { skipValue(); } while (eat(','));
                expect(']');
            }
        } else if (s[i] == 't') { i += 4; }
        else if (s[i] == 'f') { i += 5; }
        else if (s[i] == 'n') { i += 4; }
        else { num(); }
    }
};

}  // namespace

extern "C" {

char* solve_json(const char* json_cstr) {
    try {
        std::vector<BEM::BoundarySegment> segments;
        BEM::DielectricModel mat{4.2, 0.02, 1e9};
        BEM::SolverInput input{};

        JsonReader r{std::string(json_cstr)};
        r.expect('{');
        if (!r.eat('}')) {
            do {
                std::string key = r.str();
                r.expect(':');
                if (key == "segments") {
                    r.expect('[');
                    if (!r.eat(']')) {
                        do {
                            r.expect('{');
                            BEM::BoundarySegment seg{0, 0, 0, 0, 0, -1, 1.0, 1.0};
                            if (!r.eat('}')) {
                                do {
                                    std::string sk = r.str();
                                    r.expect(':');
                                    if (sk == "x1") seg.x1 = r.num();
                                    else if (sk == "y1") seg.y1 = r.num();
                                    else if (sk == "x2") seg.x2 = r.num();
                                    else if (sk == "y2") seg.y2 = r.num();
                                    else if (sk == "type") seg.type = (int)r.num();
                                    else if (sk == "conductorId") seg.conductor_id = (int)r.num();
                                    else if (sk == "erInside") seg.er_inside = r.num();
                                    else if (sk == "erOutside") seg.er_outside = r.num();
                                    else r.skipValue();
                                } while (r.eat(','));
                                r.expect('}');
                            }
                            segments.push_back(seg);
                        } while (r.eat(','));
                        r.expect(']');
                    }
                } else if (key == "frequency") input.frequency = r.num();
                else if (key == "dkRef") mat.dk_ref = r.num();
                else if (key == "dfRef") mat.df_ref = r.num();
                else if (key == "refFreq") mat.ref_freq = r.num();
                else if (key == "traceWidthM") input.trace_width_m = r.num();
                else if (key == "traceSpacingM") input.trace_spacing_m = r.num();
                else if (key == "traceThickM") input.trace_thick_m = r.num();
                else if (key == "lineLengthM") input.line_length_m = r.num();
                else if (key == "copperRoughnessM") input.copper_roughness = r.num();
                else if (key == "roughnessModel") input.roughness_model = (int)r.num();
                else if (key == "portZ0") input.port_z0 = r.num();
                else if (key == "internalLHPerM") input.internal_l_h_per_m = r.num();
                else if (key == "extraDielectricAlphaNpPerM") input.extra_dielectric_alpha_np_per_m = r.num();
                else r.skipValue();
            } while (r.eat(','));
            r.expect('}');
        }

        BEM::BEMSolver solver;
        solver.set_segments(segments);
        solver.set_substrate_material(mat);
        const BEM::SolverResult res = solver.solve(input);

        char buf[3072];
        std::snprintf(
            buf, sizeof(buf),
            "{\"isDifferential\":%s,\"z0Single\":%.8f,\"zOdd\":%.8f,\"zEven\":%.8f,"
            "\"zDiff\":%.8f,\"zComm\":%.8f,\"erEffOdd\":%.8f,\"erEffEven\":%.8f,"
            "\"delayOddPsPerMm\":%.8f,\"delayEvenPsPerMm\":%.8f,"
            "\"singleLossDbPerCm\":%.8f,\"diffLossDbPerCm\":%.8f,\"commLossDbPerCm\":%.8f,"
            "\"alphaConductorNpPerM\":%.8f,\"alphaConductorSmoothNpPerM\":%.8f,\"alphaDielectricNpPerM\":%.8f,"
            "\"rOhmPerM\":%.10e,\"lHPerM\":%.10e,\"gSPerM\":%.10e,\"cFPerM\":%.10e,"
            "\"s11\":{\"re\":%.10e,\"im\":%.10e},\"s21\":{\"re\":%.10e,\"im\":%.10e},"
            "\"sdd11\":{\"re\":%.10e,\"im\":%.10e},\"sdd21\":{\"re\":%.10e,\"im\":%.10e},"
            "\"scc11\":{\"re\":%.10e,\"im\":%.10e},\"scc21\":{\"re\":%.10e,\"im\":%.10e}}",
            res.is_differential ? "true" : "false",
            res.z0_single, res.z_odd, res.z_even,
            res.z_diff, res.z_comm, res.er_eff_odd, res.er_eff_even,
            res.delay_odd_ps_per_mm, res.delay_even_ps_per_mm,
            res.single_loss_db_per_cm, res.diff_loss_db_per_cm, res.comm_loss_db_per_cm,
            res.alpha_conductor_np_per_m, res.alpha_conductor_smooth_np_per_m, res.alpha_dielectric_np_per_m,
            res.r_ohm_per_m, res.l_h_per_m, res.g_s_per_m, res.c_f_per_m,
            res.s11.real(), res.s11.imag(), res.s21.real(), res.s21.imag(),
            res.sdd11.real(), res.sdd11.imag(), res.sdd21.real(), res.sdd21.imag(),
            res.scc11.real(), res.scc11.imag(), res.scc21.real(), res.scc21.imag()
        );

        const size_t n = std::strlen(buf);
        char* out = (char*)std::malloc(n + 1);
        std::memcpy(out, buf, n + 1);
        return out;
    } catch (const std::exception& e) {
        std::string err = std::string("{\"error\":\"") + e.what() + "\"}";
        char* out = (char*)std::malloc(err.size() + 1);
        std::memcpy(out, err.c_str(), err.size() + 1);
        return out;
    }
}

}  // extern "C"
